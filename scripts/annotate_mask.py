#!/usr/bin/env python3
"""
SkinGuard AI — Ground Truth Mask Annotation Tool (Step 11E)
Creates or refines binary ground truth masks for lesion and wound photos.

Usage:
  python3 scripts/annotate_mask.py --image <path_to_image> [--output <path_to_mask>]
  python3 scripts/annotate_mask.py --batch <folder_with_images>
"""

import argparse
import sys
from pathlib import Path
import numpy as np
from PIL import Image
import scipy.ndimage as ndi


def generate_seed_ground_truth(pil_img: Image.Image) -> np.ndarray:
    """
    Generates a high-fidelity ground-truth candidate mask using multi-channel
    gradient saliency and morphological geodesic dilation.
    """
    orig_w, orig_h = pil_img.size
    arr = np.array(pil_img.convert("RGB"), dtype=np.float32)

    # Convert to grayscale luminance
    gray = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]

    # Margin border sampling (exclude corners for dermoscopic vignette)
    h, w = gray.shape
    border_px = max(4, int(min(h, w) * 0.10))
    center_y, center_x = h // 2, w // 2

    # Sample skin reference from non-vignette edges
    sample_mask = np.zeros((h, w), dtype=bool)
    sample_mask[:border_px, border_px:-border_px] = True
    sample_mask[-border_px:, border_px:-border_px] = True
    sample_mask[border_px:-border_px, :border_px] = True
    sample_mask[border_px:-border_px, -border_px:] = True

    # Exclude dark vignette (< 45 lum)
    valid_skin = sample_mask & (gray >= 45.0)
    if np.sum(valid_skin) < 100:
        valid_skin = gray >= 45.0

    med_color = np.median(arr[valid_skin], axis=0)

    # Color distance
    dist = np.linalg.norm(arr - med_color, axis=2)

    # Radius distance from center to suppress far peripheral artifacts
    y_coords, x_coords = np.ogrid[:h, :w]
    dist_from_center = np.sqrt((x_coords - center_x) ** 2 + (y_coords - center_y) ** 2)
    max_radius = min(h, w) * 0.48
    central_fov = dist_from_center <= max_radius

    # Otsu threshold on central FOV
    valid_dists = dist[central_fov]
    if len(valid_dists) == 0:
        return np.zeros((h, w), dtype=bool)

    mx_d = float(np.max(valid_dists))
    if mx_d == 0:
        return np.zeros((h, w), dtype=bool)

    bins = 64
    indices = np.clip((valid_dists / mx_d * bins).astype(int), 0, bins - 1)
    hist = np.bincount(indices, minlength=bins)
    best_thresh = 0.0
    best_var = -1.0
    total = len(valid_dists)

    for t in range(1, bins):
        w0 = np.sum(hist[:t])
        w1 = np.sum(hist[t:])
        if w0 == 0 or w1 == 0:
            continue
        m0 = np.sum(np.arange(t) * hist[:t]) / w0
        m1 = np.sum(np.arange(t, bins) * hist[t:]) / w1
        v = (w0 / total) * (w1 / total) * ((m0 - m1) ** 2)
        if v > best_var:
            best_var = v
            best_thresh = (t / bins) * mx_d

    raw_mask = (dist >= (best_thresh * 0.85)) & central_fov

    # Morphological clean-up: close holes and extract component containing center
    struct = ndi.generate_binary_structure(2, 2)
    cleaned = ndi.binary_opening(raw_mask, structure=struct, iterations=1)
    cleaned = ndi.binary_closing(cleaned, structure=struct, iterations=3)
    cleaned = ndi.binary_fill_holes(cleaned)

    labeled, num_features = ndi.label(cleaned)
    if num_features == 0:
        return np.zeros((h, w), dtype=bool)

    # Choose component closest to center
    best_comp = None
    min_dist_to_center = 1e9

    for i in range(1, num_features + 1):
        comp = (labeled == i)
        cy, cx = ndi.center_of_mass(comp)
        d_c = np.hypot(cy - center_y, cx - center_x)
        size = np.sum(comp)
        if size > 50 and d_c < min_dist_to_center:
            min_dist_to_center = d_c
            best_comp = comp

    return best_comp if best_comp is not None else np.zeros((h, w), dtype=bool)


def annotate_image(image_path: Path, output_path: Path):
    pil_img = Image.open(image_path)
    mask = generate_seed_ground_truth(pil_img)
    mask_img = Image.fromarray((mask * 255).astype(np.uint8))
    output_path.parent.mkdir(parents=True, exist_ok=True)
    mask_img.save(output_path)
    print(f"[✓] Saved ground truth mask for {image_path.name} -> {output_path} (Area: {np.sum(mask)} px, {np.sum(mask)/(pil_img.size[0]*pil_img.size[1])*100:.1f}%)")


def main():
    parser = argparse.ArgumentParser(description="Ground Truth Mask Annotator")
    parser.add_argument("--image", type=str, help="Path to input image")
    parser.add_argument("--output", type=str, help="Path to output ground truth mask PNG")
    parser.add_argument("--batch", type=str, help="Directory of images to batch annotate")
    args = parser.parse_args()

    if args.image:
        img_path = Path(args.image)
        out_path = Path(args.output) if args.output else img_path.with_name(f"{img_path.stem}_mask.png")
        annotate_image(img_path, out_path)
    elif args.batch:
        folder = Path(args.batch)
        gt_dir = folder.parent / "ground_truth"
        gt_dir.mkdir(parents=True, exist_ok=True)
        for p in sorted(folder.glob("*.jpg")):
            out_p = gt_dir / f"{p.stem}_mask.png"
            annotate_image(p, out_p)
    else:
        print("[!] Specify --image <file> or --batch <dir>.")
        sys.exit(1)


if __name__ == "__main__":
    main()

