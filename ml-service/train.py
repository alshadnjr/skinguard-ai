"""
SkinGuard AI — HAM10000 MobileNetV2 Transfer Learning Pipeline
Trained across 7 diagnostic categories:
  0: akiec (Actinic keratoses / Bowen's disease)
  1: bcc   (Basal cell carcinoma)
  2: bkl   (Benign keratosis-like lesions)
  3: df    (Dermatofibroma)
  4: mel   (Melanoma)
  5: nv    (Melanocytic nevi)
  6: vasc  (Vascular lesions)

Key Requirements:
  - Lesion-level split (70/15/15) to prevent patient data leakage across splits.
  - Class-weighted CrossEntropyLoss to address severe dataset imbalance.
  - Two-phase training: Frozen MobileNetV2 feature extractor followed by fine-tuning.
  - Metric extraction: Accuracy, per-class sensitivity & specificity, ROC-AUC, Melanoma-vs-rest sensitivity.
"""

import argparse
import json
import os
import sys
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
try:
    import seaborn as sns
except ImportError:
    sns = None
import torch
import torch.nn as nn
from PIL import Image
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    roc_auc_score,
)
from sklearn.model_selection import GroupShuffleSplit
from sklearn.utils.class_weight import compute_class_weight
from torch.utils.data import DataLoader, Dataset
from torchvision import models, transforms

DEFAULT_CLASSES = ["akiec", "bcc", "bkl", "df", "mel", "nv", "vasc"]
CLASSES = list(DEFAULT_CLASSES)
CLASS_TO_IDX = {c: i for i, c in enumerate(CLASSES)}


class HAM10000Dataset(Dataset):
    def __init__(self, df: pd.DataFrame, transform=None):
        self.df = df.reset_index(drop=True)
        self.transform = transform

    def __len__(self):
        return len(self.df)

    def __getitem__(self, idx):
        row = self.df.iloc[idx]
        img_path = row["image_path"]
        try:
            image = Image.open(img_path).convert("RGB")
        except Exception as e:
            raise RuntimeError(f"Error loading image '{img_path}': {e}")

        if self.transform:
            image = self.transform(image)

        label = row["label_idx"]
        return image, label


def get_transforms():
    train_transform = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.RandomHorizontalFlip(p=0.5),
        transforms.RandomVerticalFlip(p=0.5),
        transforms.RandomRotation(degrees=30),
        transforms.ColorJitter(brightness=0.15, contrast=0.15),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])

    val_transform = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])

    return train_transform, val_transform


def prepare_dataset(data_dir: Path, smoke_test: bool = False):
    """
    Locates images and metadata, splits by lesion_id, and prepares DataFrames.
    """
    meta_path = data_dir / "HAM10000_metadata.csv"
    if not meta_path.is_file():
        raise FileNotFoundError(
            f"HAM10000 metadata CSV not found at '{meta_path}'.\n"
            f"Please place HAM10000_metadata.csv and image files in '{data_dir.resolve()}'."
        )

    df = pd.read_csv(meta_path)
    required_cols = {"lesion_id", "image_id", "dx"}
    if not required_cols.issubset(df.columns):
        raise ValueError(f"Metadata CSV must contain columns: {required_cols}")

    # Map image paths (searching both HAM10000_images_part_1 and HAM10000_images_part_2 and data_dir root)
    img_files = {}
    part1_count = 0
    part2_count = 0
    root_count = 0

    for p in data_dir.glob("**/*.*"):
        if p.suffix.lower() in [".jpg", ".jpeg", ".png"]:
            img_files[p.stem] = str(p)
            if "part_1" in str(p).lower():
                part1_count += 1
            elif "part_2" in str(p).lower():
                part2_count += 1
            else:
                root_count += 1

    total_images_found = len(img_files)
    print(f"[*] Scanned image directories in '{data_dir.resolve()}':")
    print(f"    - HAM10000_images_part_1: {part1_count} images found")
    print(f"    - HAM10000_images_part_2: {part2_count} images found")
    if root_count:
        print(f"    - Root / other folders:   {root_count} images found")
    print(f"    - Total unique images:    {total_images_found}")

    if not img_files:
        raise FileNotFoundError(
            f"No image files found inside '{data_dir.resolve()}'.\n"
            f"Please ensure HAM10000_images_part_1 and HAM10000_images_part_2 are placed inside '{data_dir.resolve()}'."
        )

    # Attach paths and report matched count
    df["image_path"] = df["image_id"].map(img_files)
    matched_count = int(df["image_path"].notna().sum())
    total_metadata_rows = len(df)
    print(f"[*] Matched {matched_count} images to metadata rows (out of {total_metadata_rows} rows, expected: 10,015).")

    # Filter to existing images
    df = df.dropna(subset=["image_path"]).copy()
    df["label_idx"] = df["dx"].map(CLASS_TO_IDX)
    df = df.dropna(subset=["label_idx"]).copy()
    df["label_idx"] = df["label_idx"].astype(int)

    if smoke_test:
        print(f"[*] Smoke test mode: Subsampling 200 images from {len(df)} available images.")
        df = df.head(min(200, len(df))).copy()

    # Split by lesion_id: 70% Train, 15% Val, 15% Test
    gss = GroupShuffleSplit(n_splits=1, train_size=0.70, random_state=42)
    train_idx, temp_idx = next(gss.split(df, groups=df["lesion_id"]))
    train_df = df.iloc[train_idx].copy()
    temp_df = df.iloc[temp_idx].copy()

    gss_val = GroupShuffleSplit(n_splits=1, train_size=0.50, random_state=42)
    val_idx, test_idx = next(gss_val.split(temp_df, groups=temp_df["lesion_id"]))
    val_df = temp_df.iloc[val_idx].copy()
    test_df = temp_df.iloc[test_idx].copy()

    # Verify no lesion leakage
    train_lesions = set(train_df["lesion_id"])
    val_lesions = set(val_df["lesion_id"])
    test_lesions = set(test_df["lesion_id"])
    assert len(train_lesions.intersection(val_lesions)) == 0, "Lesion leakage between train & val!"
    assert len(train_lesions.intersection(test_lesions)) == 0, "Lesion leakage between train & test!"

    print(f"[*] Dataset split completed by lesion_id:")
    print(f"    Train: {len(train_df)} images ({len(train_lesions)} lesions)")
    print(f"    Val:   {len(val_df)} images ({len(val_lesions)} lesions)")
    print(f"    Test:  {len(test_df)} images ({len(test_lesions)} lesions)")

    # PART C: Check for optional extra-class healthy skin images in data/healthy/
    healthy_dir = data_dir / "healthy"
    healthy_files = []
    if healthy_dir.is_dir():
        for p in healthy_dir.glob("**/*.*"):
            if p.suffix.lower() in [".jpg", ".jpeg", ".png"]:
                healthy_files.append(p)

    active_classes = list(DEFAULT_CLASSES)

    if healthy_files:
        print(f"[*] Found {len(healthy_files)} images in healthy skin directory: '{healthy_dir}'")
        if len(healthy_files) < 100:
            print(f"[!] Warning: Found only {len(healthy_files)} healthy images in '{healthy_dir}'.")
            print("    Recommend at least 100 images for robust representation across skin tones.")

        active_classes.append("healthy")
        healthy_idx = len(active_classes) - 1

        # Create DataFrame for healthy images
        healthy_rows = []
        for p in healthy_files:
            healthy_rows.append({
                "lesion_id": f"healthy_{p.stem}",
                "image_id": p.stem,
                "dx": "healthy",
                "image_path": str(p),
                "label_idx": healthy_idx,
            })
        healthy_df = pd.DataFrame(healthy_rows)

        # Split healthy images by file into 70% train, 15% val, 15% test
        np.random.seed(42)
        shuffled_indices = np.random.permutation(len(healthy_df))
        n_train = max(1, int(len(healthy_df) * 0.70))
        n_val = max(1, int(len(healthy_df) * 0.15)) if len(healthy_df) >= 3 else 0

        h_train = healthy_df.iloc[shuffled_indices[:n_train]].copy()
        h_val = healthy_df.iloc[shuffled_indices[n_train:n_train + n_val]].copy() if n_val > 0 else healthy_df.iloc[shuffled_indices[:n_train]].copy()
        h_test = healthy_df.iloc[shuffled_indices[n_train + n_val:]].copy() if (n_train + n_val) < len(healthy_df) else healthy_df.iloc[shuffled_indices[:n_train]].copy()

        train_df = pd.concat([train_df, h_train], ignore_index=True)
        val_df = pd.concat([val_df, h_val], ignore_index=True)
        test_df = pd.concat([test_df, h_test], ignore_index=True)

        print(f"[*] Incorporated 8th class 'healthy':")
        print(f"    Train: {len(h_train)} healthy samples (Total train: {len(train_df)})")
        print(f"    Val:   {len(h_val)} healthy samples (Total val: {len(val_df)})")
        print(f"    Test:  {len(h_test)} healthy samples (Total test: {len(test_df)})")

    return train_df, val_df, test_df, active_classes


def build_model(num_classes=7):
    model = models.mobilenet_v2(weights=models.MobileNet_V2_Weights.DEFAULT)
    in_features = model.classifier[1].in_features

    # Replace classifier head
    model.classifier = nn.Sequential(
        nn.Dropout(p=0.3),
        nn.Linear(in_features, num_classes)
    )
    return model


def train_model(train_loader, val_loader, class_weights, device, classes=None, epochs=25, smoke_test=False):
    num_classes = len(classes) if classes else len(CLASSES)
    model = build_model(num_classes=num_classes).to(device)
    criterion = nn.CrossEntropyLoss(weight=class_weights.to(device))

    # Phase 1: Train classification head with frozen features
    print("\n--- Phase 1: Training classifier head (features frozen) ---")
    for param in model.features.parameters():
        param.requires_grad = False

    optimizer = torch.optim.AdamW(model.classifier.parameters(), lr=1e-3, weight_decay=1e-4)

    phase1_epochs = 1 if smoke_test else max(2, epochs // 3)
    for epoch in range(1, phase1_epochs + 1):
        model.train()
        running_loss = 0.0
        for images, labels in train_loader:
            images, labels = images.to(device), labels.to(device)
            optimizer.zero_grad()
            outputs = model(images)
            loss = criterion(outputs, labels)
            loss.backward()
            optimizer.step()
            running_loss += loss.item() * images.size(0)

        epoch_loss = running_loss / len(train_loader.dataset)
        print(f"  Phase 1 | Epoch {epoch}/{phase1_epochs} - Loss: {epoch_loss:.4f}")

    if smoke_test:
        return model

    # Phase 2: Unfreeze top layers with lower learning rate
    print("\n--- Phase 2: Fine-tuning top layers ---")
    # Unfreeze top feature blocks
    for param in model.features[-4:].parameters():
        param.requires_grad = True

    optimizer = torch.optim.AdamW([
        {"params": model.features[-4:].parameters(), "lr": 1e-5},
        {"params": model.classifier.parameters(), "lr": 1e-4},
    ], weight_decay=1e-4)

    best_val_loss = float("inf")
    best_weights = None
    patience = 5
    patience_counter = 0

    phase2_epochs = max(2, epochs - phase1_epochs)
    for epoch in range(1, phase2_epochs + 1):
        model.train()
        train_loss = 0.0
        for images, labels in train_loader:
            images, labels = images.to(device), labels.to(device)
            optimizer.zero_grad()
            outputs = model(images)
            loss = criterion(outputs, labels)
            loss.backward()
            optimizer.step()
            train_loss += loss.item() * images.size(0)

        # Validation
        model.eval()
        val_loss = 0.0
        correct = 0
        with torch.no_grad():
            for images, labels in val_loader:
                images, labels = images.to(device), labels.to(device)
                outputs = model(images)
                loss = criterion(outputs, labels)
                val_loss += loss.item() * images.size(0)
                preds = outputs.argmax(dim=1)
                correct += (preds == labels).sum().item()

        train_loss /= len(train_loader.dataset)
        val_loss /= len(val_loader.dataset)
        val_acc = correct / len(val_loader.dataset)

        print(f"  Phase 2 | Epoch {epoch}/{phase2_epochs} - Train Loss: {train_loss:.4f} | Val Loss: {val_loss:.4f} | Val Acc: {val_acc:.4f}")

        # Early stopping check
        if val_loss < best_val_loss:
            best_val_loss = val_loss
            best_weights = model.state_dict()
            patience_counter = 0
        else:
            patience_counter += 1
            if patience_counter >= patience:
                print(f"[*] Early stopping triggered after {patience} epochs without improvement.")
                break

    if best_weights is not None:
        model.load_state_dict(best_weights)

    return model


def evaluate_and_save(model, test_loader, device, model_dir: Path, classes=None, smoke_test=False):
    target_classes = classes if classes else CLASSES
    class_to_idx = {c: i for i, c in enumerate(target_classes)}
    model.eval()
    all_preds = []
    all_probs = []
    all_labels = []

    with torch.no_grad():
        for images, labels in test_loader:
            images = images.to(device)
            outputs = model(images)
            probs = torch.softmax(outputs, dim=1).cpu().numpy()
            preds = outputs.argmax(dim=1).cpu().numpy()

            all_probs.append(probs)
            all_preds.append(preds)
            all_labels.append(labels.numpy())

    all_probs = np.vstack(all_probs)
    all_preds = np.concatenate(all_preds)
    all_labels = np.concatenate(all_labels)

    # 1. Overall accuracy
    acc = float(accuracy_score(all_labels, all_preds))

    # 2. Confusion matrix & per-class metrics
    cm = confusion_matrix(all_labels, all_preds, labels=list(range(len(target_classes))))
    per_class = {}

    for i, cls in enumerate(target_classes):
        tp = cm[i, i]
        fn = cm[i, :].sum() - tp
        fp = cm[:, i].sum() - tp
        tn = cm.sum() - (tp + fn + fp)

        sens = float(tp / (tp + fn)) if (tp + fn) > 0 else 0.0
        spec = float(tn / (tn + fp)) if (tn + fp) > 0 else 0.0
        per_class[cls] = {
            "sensitivity_recall": round(sens, 4),
            "specificity": round(spec, 4),
            "support": int(cm[i, :].sum())
        }

    # 3. Macro ROC-AUC
    try:
        if len(np.unique(all_labels)) == len(target_classes):
            roc_auc = float(roc_auc_score(all_labels, all_probs, multi_class="ovr", average="macro"))
        else:
            roc_auc = "N/A (not all classes present in test split)"
    except Exception as e:
        roc_auc = f"N/A ({e})"

    # 4. Melanoma-vs-rest sensitivity
    mel_idx = class_to_idx.get("mel", 4)
    mel_tp = cm[mel_idx, mel_idx]
    mel_fn = cm[mel_idx, :].sum() - mel_tp
    mel_sens = float(mel_tp / (mel_tp + mel_fn)) if (mel_tp + mel_fn) > 0 else 0.0

    report = {
        "model_architecture": "MobileNetV2 (Transfer Learning)",
        "dataset": "HAM10000 + Healthy Skin Extension",
        "smoke_test_run": smoke_test,
        "classes": target_classes,
        "overall_accuracy": round(acc, 4),
        "macro_roc_auc": round(roc_auc, 4) if isinstance(roc_auc, float) else roc_auc,
        "melanoma_vs_rest_sensitivity": round(mel_sens, 4),
        "per_class_metrics": per_class,
        "warning": "SMOKE TEST MODEL ONLY. Do not use for clinical inference." if smoke_test else "Academic screening prototype. Not a diagnostic medical device."
    }

    # Save metrics JSON
    metrics_path = model_dir / "metrics_report.json"
    with open(metrics_path, "w") as f:
        json.dump(report, f, indent=2)
    print(f"[*] Metrics report saved to: {metrics_path}")

    # Plot & Save Confusion Matrix
    plt.figure(figsize=(8, 6))
    if sns is not None:
        sns.heatmap(cm, annot=True, fmt="d", cmap="Blues", xticklabels=target_classes, yticklabels=target_classes)
    else:
        plt.imshow(cm, interpolation="nearest", cmap=plt.cm.Blues)
        plt.colorbar()
        tick_marks = np.arange(len(target_classes))
        plt.xticks(tick_marks, target_classes, rotation=45)
        plt.yticks(tick_marks, target_classes)
        for i in range(len(target_classes)):
            for j in range(len(target_classes)):
                plt.text(j, i, format(cm[i, j], "d"), horizontalalignment="center",
                         color="white" if cm[i, j] > cm.max() / 2 else "black")
    plt.title(f"Confusion Matrix ({len(target_classes)} Classes){' (Smoke Test)' if smoke_test else ''}")
    plt.ylabel("Ground Truth")
    plt.xlabel("Predicted Label")
    plt.tight_layout()
    cm_path = model_dir / "confusion_matrix.png"
    plt.savefig(cm_path, dpi=150)
    plt.close()
    print(f"[*] Confusion matrix plot saved to: {cm_path}")

    return report


def main():
    parser = argparse.ArgumentParser(description="Train MobileNetV2 on HAM10000 dataset")
    parser.add_argument("--data_dir", type=str, default="data", help="Directory containing HAM10000 images and metadata.csv")
    parser.add_argument("--model_dir", type=str, default="models", help="Directory where trained model and metrics are saved")
    parser.add_argument("--epochs", type=int, default=25, help="Number of training epochs")
    parser.add_argument("--batch_size", type=int, default=32, help="DataLoader batch size")
    parser.add_argument("--smoke_test", action="store_true", help="Quick pipeline verification on 200 images for 1 epoch")
    args = parser.parse_args()

    data_dir = Path(args.data_dir)
    model_dir = Path(args.model_dir)
    model_dir.mkdir(parents=True, exist_ok=True)

    # Device selection: Apple Silicon MPS -> CUDA -> CPU
    if torch.backends.mps.is_available():
        device = torch.device("mps")
    elif torch.cuda.is_available():
        device = torch.device("cuda")
    else:
        device = torch.device("cpu")
    print(f"[*] Using compute device: {device}")

    # 1. Dataset preparation
    train_df, val_df, test_df, active_classes = prepare_dataset(data_dir, smoke_test=args.smoke_test)

    # 2. Compute class weights to handle imbalance
    train_labels = train_df["label_idx"].values
    unique_classes = np.unique(train_labels)
    weights = compute_class_weight("balanced", classes=np.arange(len(active_classes)), y=train_labels)
    class_weights = torch.tensor(weights, dtype=torch.float32)
    print(f"[*] Computed class weights for {len(active_classes)} classes: {np.round(weights, 2)}")

    # 3. DataLoaders
    train_tf, val_tf = get_transforms()
    train_loader = DataLoader(HAM10000Dataset(train_df, transform=train_tf), batch_size=args.batch_size, shuffle=True)
    val_loader = DataLoader(HAM10000Dataset(val_df, transform=val_tf), batch_size=args.batch_size, shuffle=False)
    test_loader = DataLoader(HAM10000Dataset(test_df, transform=val_tf), batch_size=args.batch_size, shuffle=False)

    # 4. Save label order
    labels_file = model_dir / "labels.json"
    with open(labels_file, "w") as f:
        json.dump(active_classes, f, indent=2)

    # 5. Training
    model = train_model(
        train_loader,
        val_loader,
        class_weights=class_weights,
        device=device,
        classes=active_classes,
        epochs=args.epochs,
        smoke_test=args.smoke_test
    )

    # 6. Save model checkpoint
    model_file = model_dir / "skin_model.pt"
    torch.save(model.state_dict(), model_file)
    print(f"[*] Trained model saved to: {model_file.resolve()}")

    # 7. Evaluate on test split
    evaluate_and_save(model, test_loader, device=device, model_dir=model_dir, classes=active_classes, smoke_test=args.smoke_test)
    print("\n[✓] Pipeline execution finished successfully.")


if __name__ == "__main__":
    main()

