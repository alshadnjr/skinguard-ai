"""
SkinGuard AI — ML Prediction Service
FastAPI service exposing:
  - GET  /health   -> Model loading status & version
  - POST /predict  -> In-memory inference with normalized entropy uncertainty & Grad-CAM heatmap
"""

import base64
import io
import json
import math
import os
from pathlib import Path
from typing import Dict, Optional

import numpy as np
import torch
import torch.nn as nn
from fastapi import FastAPI, File, Header, HTTPException, Query, Request, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image
from torchvision import models, transforms
from app.segmenter import segment, create_wound_overlay

CLASSES = ["akiec", "bcc", "bkl", "df", "mel", "nv", "vasc", "healthy"]
CLASS_LABELS_MAP = {
    "akiec": "Actinic Keratosis / Bowen's Disease",
    "bcc": "Basal Cell Carcinoma",
    "bkl": "Benign Keratosis",
    "df": "Dermatofibroma",
    "mel": "Melanoma",
    "nv": "Melanocytic Nevus (Mole)",
    "vasc": "Vascular Lesion",
    "healthy": "No lesion detected / healthy-looking skin",
}

app = FastAPI(
    title="SkinGuard AI — Skin Lesion Inference Service",
    description="MobileNetV2 transfer learning inference with uncertainty estimation and Grad-CAM visual explanations.",
    version="1.0.0",
)

# CORS restricted to Node backend server
ALLOWED_ORIGIN = os.getenv("ALLOWED_ORIGIN", "http://localhost:5050")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[ALLOWED_ORIGIN],
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

# Configuration
CONFIDENCE_THRESHOLD = float(os.getenv("CONFIDENCE_THRESHOLD", "0.60"))
MODEL_PATH = Path(os.getenv("MODEL_PATH", "models/skin_model.pt"))
LABELS_PATH = Path(os.getenv("LABELS_PATH", "models/labels.json"))
ML_API_KEY = os.getenv("ML_API_KEY", "skinguard_shared_ml_secret_key_change_in_production")
MAX_FILE_SIZE = 10 * 1024 * 1024  # 10 MB

# Global Model References
DEVICE = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
model: Optional[nn.Module] = None
model_version: str = "v1.0.0-mobilenetv2"


def load_model_if_exists():
    global model, CLASSES
    if LABELS_PATH.is_file():
        try:
            with open(LABELS_PATH) as f:
                CLASSES = json.load(f)
        except Exception:
            pass

    if MODEL_PATH.is_file():
        try:
            state_dict = torch.load(MODEL_PATH, map_location=DEVICE)
            # Adapt dynamically to checkpoint output features (7 or 8 classes)
            num_classes = state_dict["classifier.1.weight"].shape[0] if "classifier.1.weight" in state_dict else len(CLASSES)
            m = models.mobilenet_v2(weights=None)
            in_features = m.classifier[1].in_features
            m.classifier = nn.Sequential(
                nn.Dropout(p=0.3),
                nn.Linear(in_features, num_classes),
            )
            m.load_state_dict(state_dict)
            m.to(DEVICE)
            m.eval()
            model = m
            print(f"[✓] ML Model loaded successfully from: {MODEL_PATH} ({num_classes} classes)")
        except Exception as e:
            print(f"[!] Warning: Could not load model from '{MODEL_PATH}': {e}")
            model = None
    else:
        print(f"[*] No model found at '{MODEL_PATH}'. /predict will return 503 until a model is trained.")
        model = None


# Load model at startup
load_model_if_exists()


@app.on_event("startup")
def startup_event():
    if model is None:
        load_model_if_exists()


def verify_api_key(x_api_key: Optional[str] = Header(None)):
    """Verifies that requests carry the shared secret key matching server configuration."""
    if not x_api_key or x_api_key != ML_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized: Missing or invalid x-api-key header.",
        )


def validate_image_bytes(data: bytes):
    if len(data) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(data) > MAX_FILE_SIZE:
        raise HTTPException(status_code=400, detail="Image exceeds maximum allowed size of 10 MB.")

    # Magic byte verification
    is_jpeg = data[:3] == b"\xff\xd8\xff"
    is_png = data[:8] == b"\x89PNG\r\n\x1a\n"

    if not is_jpeg and not is_png:
        raise HTTPException(
            status_code=400,
            detail="Invalid image format. Only authentic JPG and PNG images are supported.",
        )


def compute_normalized_entropy(probs: np.ndarray) -> float:
    """
    Computes normalized Shannon entropy H / log(C) in range [0.0, 1.0].
    Higher value denotes greater prediction uncertainty.
    """
    eps = 1e-12
    num_classes = len(probs)
    entropy = -sum(p * math.log(p + eps) for p in probs)
    max_entropy = math.log(num_classes)
    return round(float(entropy / max_entropy), 4)


def generate_gradcam(model: nn.Module, input_tensor: torch.Tensor, class_idx: int, original_image: Image.Image) -> str:
    """
    Generates a Grad-CAM heatmap overlay for the specified class index,
    producing an in-memory base64 encoded JPEG string.
    """
    feature_maps = []
    gradients = []

    # Target last conv layer of MobileNetV2
    target_layer = model.features[-1]

    def forward_hook(module, inp, out):
        feature_maps.append(out)

    def backward_hook(module, grad_in, grad_out):
        gradients.append(grad_out[0])

    h1 = target_layer.register_forward_hook(forward_hook)
    h2 = target_layer.register_full_backward_hook(backward_hook)

    try:
        model.zero_grad()
        output = model(input_tensor)
        score = output[0, class_idx]
        score.backward()

        act = feature_maps[0].detach().cpu().numpy()[0]  # [channels, H, W]
        grad = gradients[0].detach().cpu().numpy()[0]     # [channels, H, W]

        # Global average pool gradients
        weights = np.mean(grad, axis=(1, 2))  # [channels]

        # Weighted combination of feature maps
        cam = np.zeros(act.shape[1:], dtype=np.float32)
        for i, w in enumerate(weights):
            cam += w * act[i]

        # ReLU & Normalize
        cam = np.maximum(cam, 0)
        if np.max(cam) > 0:
            cam = cam / np.max(cam)

        # Resize CAM to match original image dimensions
        orig_w, orig_h = original_image.size
        cam_img = Image.fromarray((cam * 255).astype(np.uint8)).resize((orig_w, orig_h), resample=Image.BILINEAR)
        cam_arr = np.array(cam_img, dtype=np.float32) / 255.0

        # Simple Jet colormap approximation without external heavy packages
        orig_arr = np.array(original_image.convert("RGB"), dtype=np.float32)

        # Pseudo-colorize heatmap: Red for high activation, Blue for low
        heatmap = np.zeros_like(orig_arr)
        heatmap[:, :, 0] = np.clip(1.5 * cam_arr * 255, 0, 255)                  # Red
        heatmap[:, :, 1] = np.clip(255 * (1.0 - np.abs(cam_arr - 0.5) * 2), 0, 255) # Green
        heatmap[:, :, 2] = np.clip(255 * (1.0 - cam_arr), 0, 255)                # Blue

        # Alpha overlay: 60% original image + 40% heatmap
        blended = np.clip(0.6 * orig_arr + 0.4 * heatmap, 0, 255).astype(np.uint8)
        blended_img = Image.fromarray(blended)

        # Output base64 JPEG
        buf = io.BytesIO()
        blended_img.save(buf, format="JPEG", quality=85)
        b64_str = base64.b64encode(buf.getvalue()).decode("utf-8")
        return f"data:image/jpeg;base64,{b64_str}"

    finally:
        h1.remove()
        h2.remove()


@app.get("/health")
def health_check():
    """Returns the operational status and whether a trained model is currently loaded."""
    is_loaded = model is not None
    return {
        "status": "healthy" if is_loaded else "degraded",
        "service": "SkinGuard AI ML Inference Service",
        "model_loaded": is_loaded,
        "model_version": model_version if is_loaded else None,
        "classes": CLASSES,
        "disclaimer": "Academic screening prototype only. Never diagnostic.",
    }


@app.post("/predict")
async def predict_skin_lesion(
    image: UploadFile = File(...),
    x_api_key: Optional[str] = Header(None),
):
    """
    Performs real in-memory inference on an uploaded skin lesion image.
    Requires shared secret key in x-api-key header.
    Returns predicted label, confidence, uncertainty score, and Grad-CAM visualization.
    """
    verify_api_key(x_api_key)

    # 1. Read and validate image in memory only
    try:
        content = await image.read()
    except Exception:
        raise HTTPException(status_code=400, detail="Could not read uploaded image.")

    validate_image_bytes(content)

    if model is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Model not loaded. Please train or provide skin_model.pt in models/ directory.",
        )

    try:
        pil_image = Image.open(io.BytesIO(content)).convert("RGB")
    except Exception:
        raise HTTPException(status_code=400, detail="The file is not a valid decodable image.")

    # 2. Preprocessing
    preprocess = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])
    input_tensor = preprocess(pil_image).unsqueeze(0).to(DEVICE)

    # 3. Inference
    with torch.no_grad():
        logits = model(input_tensor)
        probs_tensor = torch.softmax(logits, dim=1)[0]
        probs = probs_tensor.cpu().numpy()

    top_idx = int(np.argmax(probs))
    top_confidence = float(probs[top_idx])
    raw_label = CLASSES[top_idx]

    # 4. Uncertainty (normalized Shannon entropy)
    uncertainty = compute_normalized_entropy(probs)

    # 5. Fallback rule: Inconclusive if confidence < 0.60
    if top_confidence < CONFIDENCE_THRESHOLD:
        label = "inconclusive"
        display_name = "Inconclusive – see a dermatologist"
    elif raw_label == "healthy":
        label = "healthy"
        display_name = "No lesion detected / healthy-looking skin"
    else:
        label = raw_label
        display_name = CLASS_LABELS_MAP.get(raw_label, raw_label)

    # 6. Grad-CAM visual explanation
    try:
        gradcam_base64 = generate_gradcam(model, input_tensor, top_idx, pil_image)
    except Exception as e:
        print(f"[!] Grad-CAM generation warning: {e}")
        gradcam_base64 = None

    active_model_classes = CLASSES[:len(probs)]
    probabilities_dict = {
        cls_name: round(float(probs[i]), 4) for i, cls_name in enumerate(active_model_classes)
    }

    return {
        "label": label,
        "display_name": display_name,
        "confidence": round(top_confidence, 4),
        "uncertainty": uncertainty,
        "probabilities": probabilities_dict,
        "gradcam_image_base64": gradcam_base64,
        "model_version": model_version,
        "fairness_notice": (
            "Accuracy may vary across diverse skin tones and Fitzpatrick phototypes. "
            "This model is an experimental screening tool and cannot provide a clinical diagnosis."
        ),
    }


@app.post("/segment-wound")
async def segment_wound_endpoint(
    image: UploadFile = File(...),
    pixels_per_cm: Optional[float] = Query(None, description="Optional calibration factor: pixels per cm"),
    x_api_key: Optional[str] = Header(None),
):
    """
    Performs wound boundary segmentation and surface area estimation.
    In-memory processing only. Returns relative area percentage and optional calibrated area in cm2.
    """
    verify_api_key(x_api_key)

    try:
        content = await image.read()
    except Exception:
        raise HTTPException(status_code=400, detail="Could not read uploaded image.")

    validate_image_bytes(content)

    try:
        pil_image = Image.open(io.BytesIO(content)).convert("RGB")
    except Exception:
        raise HTTPException(status_code=400, detail="The file is not a valid decodable image.")

    orig_w, orig_h = pil_image.size
    total_pixels = orig_w * orig_h

    # Pluggable wound segmentation
    mask = segment(pil_image)
    area_pixels = int(np.sum(mask))

    if area_pixels == 0:
        return {
            "success": False,
            "area_pixels": 0,
            "area_pct_of_image": 0.0,
            "area_cm2": None,
            "pixels_per_cm": pixels_per_cm,
            "measurement_basis": "relative estimate",
            "mask_overlay_base64": None,
            "image_width": orig_w,
            "image_height": orig_h,
            "confidence_note": "Could not clearly segment wound boundary from surrounding skin. Please ensure sharp focus and balanced lighting.",
        }

    area_pct = round(float((area_pixels / total_pixels) * 100), 2)

    # Optional calibration
    area_cm2 = None
    measurement_basis = "relative estimate"
    if pixels_per_cm is not None and pixels_per_cm > 0:
        area_cm2 = round(float(area_pixels / (pixels_per_cm**2)), 2)
        measurement_basis = "calibrated cm²"

    overlay_base64 = create_wound_overlay(pil_image, mask)

    return {
        "success": True,
        "area_pixels": area_pixels,
        "area_pct_of_image": area_pct,
        "area_cm2": area_cm2,
        "pixels_per_cm": pixels_per_cm,
        "measurement_basis": measurement_basis,
        "mask_overlay_base64": overlay_base64,
        "image_width": orig_w,
        "image_height": orig_h,
        "confidence_note": (
            "Classical wound segmentation based on color distance and morphological filtering. "
            "Relative area estimate unless calibrated with reference scale."
        ),
    }

