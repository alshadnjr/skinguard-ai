import io
import base64
import numpy as np
from PIL import Image
import scipy.ndimage as ndi


def classical_segmentation(pil_image: Image.Image) -> np.ndarray:
    """
    Performs classical skin wound segmentation using border-sampled background median,
    color distance, Otsu thresholding, morphological closing/opening, and largest connected component extraction.
    Returns boolean 2D numpy array (mask) matching input image size (True = wound, False = background).
    """
    orig_w, orig_h = pil_image.size

    # Scale down for fast calculation if high resolution
    scale = min(1.0, 512.0 / max(orig_w, orig_h))
    proc_w = max(10, int(orig_w * scale))
    proc_h = max(10, int(orig_h * scale))

    proc_img = pil_image.resize((proc_w, proc_h), Image.Resampling.BILINEAR).convert("RGB")
    arr = np.array(proc_img, dtype=np.float32)

    # 1. Border-sampled background colour (margin = 12.5% of height)
    border_px = max(2, int(proc_h / 8))
    top = arr[:border_px, :, :].reshape(-1, 3)
    bottom = arr[proc_h - border_px :, :, :].reshape(-1, 3)
    left = arr[:, :border_px, :].reshape(-1, 3)
    right = arr[:, proc_w - border_px :, :].reshape(-1, 3)
    borders = np.vstack([top, bottom, left, right])

    bg_median = np.median(borders, axis=0)

    # 2. Euclidean color distance
    dist = np.linalg.norm(arr - bg_median, axis=2)
    max_d = float(np.max(dist))

    if max_d == 0:
        return np.zeros((orig_h, orig_w), dtype=bool)

    # 3. Otsu thresholding across 64 bins
    bins = 64
    indices = np.clip((dist / max_d * bins).astype(int), 0, bins - 1)
    hist = np.bincount(indices.flat, minlength=bins)
    total = proc_w * proc_h
    best_thresh_val = 0.0
    best_var = -1.0

    for t in range(1, bins):
        w0 = np.sum(hist[:t])
        w1 = np.sum(hist[t:])
        if w0 == 0 or w1 == 0:
            continue
        m0 = np.sum(np.arange(t) * hist[:t]) / w0
        m1 = np.sum(np.arange(t, bins) * hist[t:]) / w1
        var = (w0 / total) * (w1 / total) * ((m0 - m1) ** 2)
        if var > best_var:
            best_var = var
            best_thresh_val = (t / bins) * max_d

    raw_mask = dist >= best_thresh_val

    # 4. Morphological clean-up: binary opening to remove speckles, closing to seal holes
    struct = ndi.generate_binary_structure(2, 1)
    cleaned = ndi.binary_opening(raw_mask, structure=struct, iterations=1)
    cleaned = ndi.binary_closing(cleaned, structure=struct, iterations=2)

    # 5. Extract largest connected component
    labeled, num_features = ndi.label(cleaned)
    if num_features == 0:
        return np.zeros((orig_h, orig_w), dtype=bool)

    sizes = ndi.sum(cleaned, labeled, range(1, num_features + 1))
    largest_label = int(np.argmax(sizes)) + 1
    final_proc_mask = labeled == largest_label

    # Acceptance criteria: wound must occupy between 0.5% and 85% of image
    area_pct = np.sum(final_proc_mask) / (proc_w * proc_h)
    if area_pct < 0.005 or area_pct > 0.85:
        return np.zeros((orig_h, orig_w), dtype=bool)

    # Resize mask to original dimensions
    if (proc_w, proc_h) != (orig_w, orig_h):
        mask_img = Image.fromarray(final_proc_mask.astype(np.uint8)).resize(
            (orig_w, orig_h), Image.Resampling.NEAREST
        )
        return np.array(mask_img, dtype=bool)

    return final_proc_mask


def segment(pil_image: Image.Image) -> np.ndarray:
    """
    Pluggable segmentation interface:
    Currently implements classical color-distance + Otsu segmentation.
    Can be replaced with a deep learning U-Net / MobileNetV2 segmentation model without changing downstream callers.
    """
    return classical_segmentation(pil_image)


def create_wound_overlay(pil_image: Image.Image, mask: np.ndarray) -> str:
    """
    Produces a base64-encoded JPEG image displaying a teal overlay and perimeter outline over the wound.
    """
    orig_arr = np.array(pil_image.convert("RGB"), dtype=np.float32)
    overlay_arr = orig_arr.copy()

    # Semi-transparent teal tint (13, 148, 136) over segmented wound
    if np.any(mask):
        overlay_arr[mask, 0] = np.clip(0.6 * orig_arr[mask, 0] + 0.4 * 13, 0, 255)
        overlay_arr[mask, 1] = np.clip(0.6 * orig_arr[mask, 1] + 0.4 * 148, 0, 255)
        overlay_arr[mask, 2] = np.clip(0.6 * orig_arr[mask, 2] + 0.4 * 136, 0, 255)

        # Highlight boundary with bright teal (20, 184, 166)
        struct = ndi.generate_binary_structure(2, 1)
        dilated = ndi.binary_dilation(mask, structure=struct, iterations=2)
        perimeter = dilated & (~mask)
        overlay_arr[perimeter] = [20, 184, 166]

    overlay_img = Image.fromarray(overlay_arr.astype(np.uint8))
    buf = io.BytesIO()
    overlay_img.save(buf, format="JPEG", quality=85)
    b64_str = base64.b64encode(buf.getvalue()).decode("utf-8")
    return f"data:image/jpeg;base64,{b64_str}"

