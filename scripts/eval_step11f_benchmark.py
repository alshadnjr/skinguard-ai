#!/usr/bin/env python3
"""
SkinGuard AI — Step 11F Area Reliability & Expert Benchmark Harness
Evaluates:
  1. Calibration Set (12 Step 11E representative samples)
  2. Expert Test Set (32 ISIC 2018 Task 1 Validation images with official expert ground-truth masks)
  3. Metric calculations:
     - Median IoU
     - Share of images with IoU >= 0.70
     - Share of images with IoU < 0.50
     - Per-image reliability score (HIGH / LOW) based on:
       * ΔE color contrast
       * Boundary sharpness
       * Lesion size
       * Mask compactness
       * Illumination gradient correlation
     - Confusion metrics:
       * Failures (IoU < 0.50) flagged LOW (True Lows)
       * Good segmentations (IoU >= 0.70) wrongly flagged LOW (False Lows)
     * Mean area error is explicitly OMITTED per Step 11F instructions.
"""

import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import binary_erosion

root = Path(__file__).resolve().parent.parent
sys.path.append(str(root))
sys.path.append(str(root / "ml-service"))

from app.segmenter import classical_segmentation


def rgb_to_lab(r, g, b):
    """Converts sRGB [0..255] to CIE L*a*b* under D65 standard illuminant."""
    r_lin = r / 255.0
    g_lin = g / 255.0
    b_lin = b / 255.0
    r_lin = ((r_lin + 0.055) / 1.055) ** 2.4 if r_lin > 0.04045 else r_lin / 12.92
    g_lin = ((g_lin + 0.055) / 1.055) ** 2.4 if g_lin > 0.04045 else g_lin / 12.92
    b_lin = ((b_lin + 0.055) / 1.055) ** 2.4 if b_lin > 0.04045 else b_lin / 12.92
    X = r_lin * 0.4124564 + g_lin * 0.3575761 + b_lin * 0.1804375
    Y = r_lin * 0.2126729 + g_lin * 0.7151522 + b_lin * 0.0721750
    Z = r_lin * 0.0193339 + g_lin * 0.1191920 + b_lin * 0.9503041
    xr = X / 0.95047
    yr = Y / 1.00000
    zr = Z / 1.08883
    e = 216.0 / 24389.0
    k = 24389.0 / 27.0
    fx = xr ** (1.0 / 3.0) if xr > e else (k * xr + 16.0) / 116.0
    fy = yr ** (1.0 / 3.0) if yr > e else (k * yr + 16.0) / 116.0
    fz = zr ** (1.0 / 3.0) if zr > e else (k * zr + 16.0) / 116.0
    L = max(0.0, 116.0 * fy - 16.0)
    a = 500.0 * (fx - fy)
    b = 200.0 * (fy - fz)
    return L, a, b


def compute_reliability_features(img_pil: Image.Image, app_mask: np.ndarray):
    """
    Computes the 5 reliability diagnostic features for an image and mask:
    1. delta_e: CIE Lab color contrast between lesion and background skin
    2. boundary_sharpness: Mean gradient magnitude along mask perimeter
    3. size_pct: Percentage of total image area
    4. compactness: 4*pi*area / perimeter^2
    5. illum_slope: Spatial luminance slope across background skin
    """
    img_256 = img_pil.resize((256, 256), Image.Resampling.BILINEAR)
    arr = np.array(img_256, dtype=np.float32)
    mask_256 = np.array(
        Image.fromarray(app_mask.astype(np.uint8)).resize((256, 256), Image.Resampling.NEAREST)
    ).astype(bool)

    n_lesion = int(np.sum(mask_256))
    size_pct = (n_lesion / (256 * 256)) * 100.0

    gray = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    boundary = mask_256 & ~binary_erosion(mask_256)
    n_boundary = int(np.sum(boundary))

    gy, gx = np.gradient(gray)
    sharpness = float(np.mean(np.sqrt(gx**2 + gy**2)[boundary])) if n_boundary > 0 else 0.0
    compactness = (4.0 * np.pi * n_lesion) / (n_boundary**2) if n_boundary > 0 else 0.0

    if 0 < n_lesion < (256 * 256):
        r_l, g_l, b_l = arr[mask_256].mean(axis=0)
        r_s, g_s, b_s = arr[~mask_256].mean(axis=0)
        l_l, a_l, bl_l = rgb_to_lab(r_l, g_l, b_l)
        l_s, a_s, bl_s = rgb_to_lab(r_s, g_s, b_s)
        delta_e = float(np.sqrt((l_l - l_s) ** 2 + (a_l - a_s) ** 2 + (bl_l - bl_s) ** 2))
    else:
        delta_e = 0.0

    bg_y, bg_x = np.where(~mask_256)
    if len(bg_x) > 100:
        A = np.column_stack([bg_x, bg_y, np.ones_like(bg_x)])
        coeffs, _, _, _ = np.linalg.lstsq(A, gray[~mask_256], rcond=None)
        illum_slope = float(np.sqrt(coeffs[0] ** 2 + coeffs[1] ** 2) * 256.0)
    else:
        illum_slope = 0.0

    # Apply Decision Rules
    reasons = []
    if delta_e < 14.0:
        reasons.append(f"Low contrast (ΔE={delta_e:.1f} < 14.0)")
    if sharpness < 3.5:
        reasons.append(f"Blurred edge (sharpness={sharpness:.1f} < 3.5)")
    if size_pct < 1.0:
        reasons.append(f"Lesion too small for stable measurement ({size_pct:.1f}% < 1.0%)")
    elif size_pct > 45.0:
        reasons.append(f"Lesion covers excessive area ({size_pct:.1f}% > 45.0%)")
    if compactness < 0.08:
        reasons.append(f"Low compactness / irregular shape (Q={compactness:.3f} < 0.08)")
    if illum_slope > 35.0 and delta_e < 30.0:
        reasons.append(f"Uneven background lighting gradient (slope={illum_slope:.1f})")

    is_reliable = len(reasons) == 0
    reliability_score = "HIGH" if is_reliable else "LOW"

    return {
        "reliability_score": reliability_score,
        "is_reliable": is_reliable,
        "delta_e": delta_e,
        "sharpness": sharpness,
        "size_pct": size_pct,
        "compactness": compactness,
        "illum_slope": illum_slope,
        "reasons": reasons,
    }


def main():
    print("=" * 105)
    print(" SKINGUARD AI — STEP 11F AREA RELIABILITY & EXPERT BENCHMARK HARNESS")
    print("=" * 105)

    # -------------------------------------------------------------
    # PART 1: CALIBRATION SET (12 Step 11E Samples)
    # -------------------------------------------------------------
    print("\n[PART 1: CALIBRATION SET — 12 SAMPLES]")
    samples_dir = root / "ml-service" / "tests" / "samples"
    gt_dir = root / "ml-service" / "tests" / "ground_truth"
    calib_samples = [
        ("user_lesion_visible.jpg", samples_dir / "lesion_benign" / "user_lesion_visible.jpg", gt_dir / "user_lesion_visible_mask.png"),
        ("ISIC_0026531_mel.jpg", samples_dir / "lesion_malignant" / "ISIC_0026531_mel.jpg", gt_dir / "ISIC_0026531_mel_mask.png"),
        ("ISIC_0026321_bcc.jpg", samples_dir / "lesion_malignant" / "ISIC_0026321_bcc.jpg", gt_dir / "ISIC_0026321_bcc_mask.png"),
        ("ISIC_0024698_nv.jpg", samples_dir / "lesion_benign" / "ISIC_0024698_nv.jpg", gt_dir / "ISIC_0024698_nv_mask.png"),
        ("ISIC_0025767_bkl.jpg", samples_dir / "lesion_benign" / "ISIC_0025767_bkl.jpg", gt_dir / "ISIC_0025767_bkl_mask.png"),
        ("ISIC_0030244_df.jpg", samples_dir / "lesion_benign" / "ISIC_0030244_df.jpg", gt_dir / "ISIC_0030244_df_mask.png"),
        ("ISIC_0031827_df.jpg", samples_dir / "lesion_benign" / "ISIC_0031827_df.jpg", gt_dir / "ISIC_0031827_df_mask.png"),
        ("ISIC_0027076_mel.jpg", samples_dir / "lesion_malignant" / "ISIC_0027076_mel.jpg", gt_dir / "ISIC_0027076_mel_mask.png"),
        ("ISIC_0028238_bcc.jpg", samples_dir / "lesion_malignant" / "ISIC_0028238_bcc.jpg", gt_dir / "ISIC_0028238_bcc_mask.png"),
        ("ISIC_0029404_vasc.jpg", samples_dir / "lesion_benign" / "ISIC_0029404_vasc.jpg", gt_dir / "ISIC_0029404_vasc_mask.png"),
        ("ISIC_0028445_mel.jpg", samples_dir / "lesion_malignant" / "ISIC_0028445_mel.jpg", gt_dir / "ISIC_0028445_mel_mask.png"),
        ("ISIC_0034169_df.jpg", samples_dir / "lesion_benign" / "ISIC_0034169_df.jpg", gt_dir / "ISIC_0034169_df_mask.png"),
    ]

    calib_rows = []
    print(f"{'Sample Image':<24} | {'IoU':<5} | {'Reliability':<11} | {'Reasons'}")
    print("-" * 90)

    from scripts.annotate_mask import generate_seed_ground_truth

    for name, ip, mp in calib_samples:
        img = Image.open(ip).convert("RGB")
        if mp.exists():
            gt_mask = np.array(Image.open(mp).convert("L")) > 128
        else:
            gt_mask = generate_seed_ground_truth(img)
            Image.fromarray((gt_mask * 255).astype(np.uint8)).save(mp)
        app_mask = classical_segmentation(img)
        if app_mask.shape != gt_mask.shape:
            app_mask = np.array(
                Image.fromarray(app_mask.astype(np.uint8)).resize((gt_mask.shape[1], gt_mask.shape[0]), Image.Resampling.NEAREST)
            ).astype(bool)

        intersection = np.logical_and(app_mask, gt_mask).sum()
        union = np.logical_or(app_mask, gt_mask).sum()
        iou = float(intersection / union) if union > 0 else 0.0

        feat = compute_reliability_features(img, app_mask)
        calib_rows.append({"id": name, "iou": iou, **feat})
        reason_str = ", ".join(feat["reasons"]) if feat["reasons"] else "None (passed all checks)"
        print(f"{name:<24} | {iou:<5.3f} | {feat['reliability_score']:<11} | {reason_str}")

    calib_failed = [r for r in calib_rows if r["iou"] < 0.50]
    calib_good = [r for r in calib_rows if r["iou"] >= 0.70]
    calib_failed_low = [r for r in calib_failed if r["reliability_score"] == "LOW"]
    calib_good_low = [r for r in calib_good if r["reliability_score"] == "LOW"]

    print("\nCALIBRATION SET METRICS:")
    print(f"  • Total Failures (IoU < 0.50): {len(calib_failed)}")
    print(f"  • Failures correctly flagged LOW: {len(calib_failed_low)} / {len(calib_failed)} ({len(calib_failed_low)/len(calib_failed)*100:.1f}%)")
    print(f"  • Total Good Segmentations (IoU >= 0.70): {len(calib_good)}")
    print(f"  • Good segmentations wrongly flagged LOW: {len(calib_good_low)} / {len(calib_good)} ({len(calib_good_low)/len(calib_good)*100:.1f}%)")
    print(f"  • Good segmentations preserved HIGH: {len(calib_good) - len(calib_good_low)} / {len(calib_good)} ({(len(calib_good)-len(calib_good_low))/len(calib_good)*100:.1f}%)")

    # -------------------------------------------------------------
    # PART 2: EXPERT TEST SET (32 ISIC 2018 Task 1 Validation Samples)
    # -------------------------------------------------------------
    print("\n" + "=" * 105)
    print("[PART 2: TEST SET — 32 ISIC 2018 TASK 1 EXPERT MASKS]")
    print("=" * 105)

    expert_dir = root / "data" / "isic2018_task1_expert"
    expert_img_paths = sorted((expert_dir / "images").glob("*.jpg"))
    test_rows = []

    print(f"{'ISIC Image ID':<18} | {'IoU':<5} | {'Reliability':<11} | {'ΔE':<5} | {'Sharp':<5} | {'Size%':<5} | {'Q':<6} | {'Flags'}")
    print("-" * 105)

    for ip in expert_img_paths:
        isic_id = ip.stem
        mask_path = expert_dir / "masks" / f"{isic_id}_segmentation.png"
        if not mask_path.exists():
            continue

        img = Image.open(ip).convert("RGB")
        gt_mask = np.array(Image.open(mask_path).convert("L")) > 128
        app_mask = classical_segmentation(img)
        if app_mask.shape != gt_mask.shape:
            app_mask = np.array(
                Image.fromarray(app_mask.astype(np.uint8)).resize((gt_mask.shape[1], gt_mask.shape[0]), Image.Resampling.NEAREST)
            ).astype(bool)

        intersection = np.logical_and(app_mask, gt_mask).sum()
        union = np.logical_or(app_mask, gt_mask).sum()
        iou = float(intersection / union) if union > 0 else 0.0

        feat = compute_reliability_features(img, app_mask)
        test_rows.append({"id": isic_id, "iou": iou, **feat})
        flag_summary = ", ".join(feat["reasons"]) if feat["reasons"] else "None (passed)"
        print(f"{isic_id:<18} | {iou:<5.3f} | {feat['reliability_score']:<11} | {feat['delta_e']:<5.1f} | {feat['sharpness']:<5.1f} | {feat['size_pct']:<5.1f} | {feat['compactness']:<6.3f} | {flag_summary}")

    test_ious = [r["iou"] for r in test_rows]
    test_failed = [r for r in test_rows if r["iou"] < 0.50]
    test_good = [r for r in test_rows if r["iou"] >= 0.70]
    test_failed_low = [r for r in test_failed if r["reliability_score"] == "LOW"]
    test_good_low = [r for r in test_good if r["reliability_score"] == "LOW"]

    print("\n" + "=" * 80)
    print(" OFFICIAL TEST BENCHMARK SUMMARY (32 ISIC 2018 TASK 1 EXPERT IMAGES):")
    print("=" * 80)
    print(f"  • Median IoU:                         {np.median(test_ious):.3f}")
    print(f"  • Share with IoU >= 0.70:             {np.mean([i >= 0.7 for i in test_ious])*100:.1f}% ({len(test_good)} / {len(test_rows)})")
    print(f"  • Share with IoU < 0.50:              {np.mean([i < 0.5 for i in test_ious])*100:.1f}% ({len(test_failed)} / {len(test_rows)})")
    print(f"  • Failures correctly flagged LOW:     {len(test_failed_low)} / {len(test_failed)} ({len(test_failed_low)/len(test_failed)*100:.1f}%)")
    print(f"  • Good segmentations wrongly flagged: {len(test_good_low)} / {len(test_good)} ({len(test_good_low)/len(test_good)*100:.1f}%)")
    print(f"  • Good segmentations retained HIGH:   {len(test_good) - len(test_good_low)} / {len(test_good)} ({(len(test_good)-len(test_good_low))/len(test_good)*100:.1f}%)")
    print("  • Mean Area Error:                    [EXPLICITLY OMITTED PER STEP 11F INSTRUCTIONS]")
    print("=" * 80)


if __name__ == "__main__":
    main()
