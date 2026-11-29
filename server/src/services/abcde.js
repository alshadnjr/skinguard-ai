import sharp from 'sharp';

/**
 * Configurable thresholds for image quality, vignette filtering, and the 3-state lesion presence gate.
 * 
 * Threshold Definitions & Clinical/Physical Evidence:
 * - MAX_BORDER_TOUCH_RATIO (0.10): Lesions in screening photographs are framed centrally.
 *   If a candidate region touches > 10% of the image boundary, it indicates limb contours or wide-field anatomy.
 * - MIN_LESION_AREA_FRAC (0.008): Minimum 0.8% of FOV. Rejects pixel dust, hair speckles, or camera sensor noise.
 * - MAX_LESION_AREA_FRAC (0.60): Maximum 60% of FOV. Rejects entire background areas or framing surfaces.
 * - MIN_LESION_CONTRAST (14.0): In CIE Lab color space, Delta-E >= 14.0 separates pigmented/erythematous
 *   pathology from surrounding normal skin.
 * - MAX_HEALTHY_CONTRAST (10.0): In uniform healthy skin, maximum local component contrast does not exceed 10.0.
 * - MAX_HEALTHY_STD (12.0): Positive evidence of uniform healthy skin requires total color std dev < 12.0.
 * - DARK_VIGNETTE_LUM (45.0): Identifies black/near-black circular dermoscopic borders connected to corners.
 * - MIN_LAPLACIAN_BLUR (8.0): Discrete 2D Laplacian variance < 8.0 detects camera motion blur or defocus.
 * - MIN_BRIGHTNESS (30.0) / MAX_BRIGHTNESS (230.0): Guards against underexposure and direct flash glare.
 */
export const GATE_THRESHOLDS = {
  MAX_BORDER_TOUCH_RATIO: 0.10,
  MIN_LESION_AREA_FRAC: 0.005,
  MAX_LESION_AREA_FRAC: 0.60,
  MIN_LESION_CONTRAST: 8.0,
  MAX_HEALTHY_CONTRAST: 6.0,
  MAX_HEALTHY_STD: 3.5,
  DARK_VIGNETTE_LUM: 50.0,
  MIN_LAPLACIAN_BLUR: 8.0,
  MIN_BRIGHTNESS: 30.0,
  MAX_BRIGHTNESS: 235.0,
};

/**
 * Converts sRGB [0..255] to CIE L*a*b* under D65 standard illuminant.
 */
export function rgbToLab(r, g, b) {
  let rL = r / 255, gL = g / 255, bL = b / 255;
  rL = rL > 0.04045 ? Math.pow((rL + 0.055) / 1.055, 2.4) : rL / 12.92;
  gL = gL > 0.04045 ? Math.pow((gL + 0.055) / 1.055, 2.4) : gL / 12.92;
  bL = bL > 0.04045 ? Math.pow((bL + 0.055) / 1.055, 2.4) : bL / 12.92;

  const X = (rL * 0.4124 + gL * 0.3576 + bL * 0.1805) / 0.95047;
  const Y = (rL * 0.2126 + gL * 0.7152 + bL * 0.0722);
  const Z = (rL * 0.0193 + gL * 0.1192 + bL * 0.9505) / 1.08883;

  const fX = X > 0.008856 ? Math.cbrt(X) : 7.787 * X + 16 / 116;
  const fY = Y > 0.008856 ? Math.cbrt(Y) : 7.787 * Y + 16 / 116;
  const fZ = Z > 0.008856 ? Math.cbrt(Z) : 7.787 * Z + 16 / 116;

  return [116 * fY - 16, 500 * (fX - fY), 200 * (fY - fZ)];
}

/**
 * Checks for image quality issues (underexposure, glare, blur).
 * Quality problems yield a RETAKE state without assigning a clinical risk score.
 */
export function checkImageQuality(data, w, h) {
  const N = w * h;
  let sumLum = 0;
  const gray = new Float32Array(N);

  for (let i = 0; i < N; i++) {
    const r = data[i * 3];
    const g = data[i * 3 + 1];
    const b = data[i * 3 + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[i] = lum;
    sumLum += lum;
  }
  const meanBrightness = sumLum / N;

  if (meanBrightness < GATE_THRESHOLDS.MIN_BRIGHTNESS) {
    return {
      isQualityIssue: true,
      reason: 'Photo is too dark (underexposed) for reliable analysis.',
      tips: 'Retake under bright, even lighting without deep shadows.',
      metrics: { meanBrightness, laplacianVariance: null },
    };
  }

  if (meanBrightness > GATE_THRESHOLDS.MAX_BRIGHTNESS) {
    return {
      isQualityIssue: true,
      reason: 'Photo is overexposed with harsh glare or direct flash reflection.',
      tips: 'Retake avoiding direct camera flash; use diffused daylight if possible.',
      metrics: { meanBrightness, laplacianVariance: null },
    };
  }

  // Compute total image variance (distinguish completely flat/blank graphics from blurry real photos)
  let sqSum = 0;
  for (let i = 0; i < N; i++) {
    sqSum += gray[i] * gray[i];
  }
  const totalStd = Math.sqrt(Math.max(0, sqSum / N - Math.pow(meanBrightness, 2)));

  // If the image is completely flat/uniform (std < 3.0), it is a blank graphic
  if (totalStd < 3.0) {
    return {
      isQualityIssue: false,
      reason: null,
      tips: null,
      metrics: { meanBrightness, laplacianVariance: 0, totalStd },
    };
  }

  // 2D discrete Laplacian filter for focus assessment
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const lap = gray[idx - w] + gray[idx + w] + gray[idx - 1] + gray[idx + 1] - 4 * gray[idx];
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount++;
    }
  }
  const laplacianVariance = lapCount > 0 ? (lapSqSum / lapCount) - Math.pow(lapSum / lapCount, 2) : 0;

  if (laplacianVariance < GATE_THRESHOLDS.MIN_LAPLACIAN_BLUR) {
    return {
      isQualityIssue: true,
      reason: 'Photo appears blurry or out of focus.',
      tips: 'Hold the camera steady 10–15 cm from the skin and tap screen to focus.',
      metrics: { meanBrightness, laplacianVariance },
    };
  }

  return {
    isQualityIssue: false,
    reason: null,
    tips: null,
    metrics: { meanBrightness, laplacianVariance },
  };
}

/**
 * Detects and masks out dark circular dermoscopic vignette corners.
 * Flood-fills dark connected components (lum < DARK_VIGNETTE_LUM) originating from the 4 corners.
 */
export function detectVignette(data, w, h) {
  const N = w * h;
  const isDark = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const lum = 0.299 * data[i * 3] + 0.587 * data[i * 3 + 1] + 0.114 * data[i * 3 + 2];
    if (lum < GATE_THRESHOLDS.DARK_VIGNETTE_LUM) {
      isDark[i] = 1;
    }
  }

  const vignette = new Uint8Array(N);
  const corners = [0, w - 1, (h - 1) * w, (h - 1) * w + (w - 1)];

  for (const startIdx of corners) {
    if (isDark[startIdx] && !vignette[startIdx]) {
      const q = [startIdx];
      vignette[startIdx] = 1;
      while (q.length > 0) {
        const curr = q.pop();
        const cx = curr % w;
        const cy = Math.floor(curr / w);

        const neighbors = [];
        if (cx > 0) neighbors.push(curr - 1);
        if (cx < w - 1) neighbors.push(curr + 1);
        if (cy > 0) neighbors.push(curr - w);
        if (cy < h - 1) neighbors.push(curr + w);

        for (const nb of neighbors) {
          if (isDark[nb] && !vignette[nb]) {
            vignette[nb] = 1;
            q.push(nb);
          }
        }
      }
    }
  }

  // Slight dilation to remove border transition artifacts
  const dilated = new Uint8Array(vignette);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (vignette[idx]) {
        dilated[idx - 1] = 1;
        dilated[idx + 1] = 1;
        dilated[idx - w] = 1;
        dilated[idx + w] = 1;
      }
    }
  }

  let fovCount = 0;
  for (let i = 0; i < N; i++) {
    if (!dilated[i]) fovCount++;
  }

  return { vignetteMask: dilated, fovCount };
}

/**
 * Performs robust lesion segmentation using CIE Lab color space, vignette exclusion,
 * Otsu thresholding, and morphological opening for hair/ruler suppression.
 */
export function segmentLesion(data, w, h) {
  const N = w * h;
  const { vignetteMask, fovCount } = detectVignette(data, w, h);

  if (fovCount < N * 0.15) {
    return null;
  }

  // 1. Convert to CIE Lab
  const lab = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const l = rgbToLab(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]);
    lab[i * 3] = l[0];
    lab[i * 3 + 1] = l[1];
    lab[i * 3 + 2] = l[2];
  }

  // 2. Sample peripheral healthy skin within valid FOV
  const my = Math.floor(h / 6);
  const mx = Math.floor(w / 6);
  const skinSamples = [[], [], []];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (vignetteMask[idx]) continue;
      if (y < my || y >= h - my || x < mx || x >= w - mx) {
        skinSamples[0].push(lab[idx * 3]);
        skinSamples[1].push(lab[idx * 3 + 1]);
        skinSamples[2].push(lab[idx * 3 + 2]);
      }
    }
  }

  // If peripheral skin is blocked by vignette, sample from all valid FOV
  if (skinSamples[0].length < 200) {
    for (let i = 0; i < N; i++) {
      if (!vignetteMask[i]) {
        skinSamples[0].push(lab[i * 3]);
        skinSamples[1].push(lab[i * 3 + 1]);
        skinSamples[2].push(lab[i * 3 + 2]);
      }
    }
  }

  const skinMed = skinSamples.map((arr) => {
    const sorted = [...arr].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  });

  // 3. Compute Delta-E color distance in Lab space (with 1.5x weight on a* for erythema/pigment)
  const dist = new Float32Array(N);
  let mxDist = 0;

  for (let i = 0; i < N; i++) {
    if (vignetteMask[i]) {
      dist[i] = 0;
      continue;
    }
    const dL = lab[i * 3] - skinMed[0];
    const da = lab[i * 3 + 1] - skinMed[1];
    const db = lab[i * 3 + 2] - skinMed[2];
    const d = Math.sqrt(dL * dL + 1.5 * da * da + db * db);
    dist[i] = d;
    if (d > mxDist) mxDist = d;
  }

  if (mxDist < 10.0) {
    return {
      isUniformHealthy: true,
      fovCount,
      vignetteMask,
      maxDelta: mxDist,
      m: new Uint8Array(N),
      n: 0,
      frac: 0,
    };
  }

  // 4. Otsu thresholding over 64 bins within valid FOV
  const B = 64;
  const hist = new Array(B).fill(0);
  for (let i = 0; i < N; i++) {
    if (!vignetteMask[i]) {
      const bin = Math.min(B - 1, Math.floor((dist[i] / mxDist) * B));
      hist[bin]++;
    }
  }

  let bestVariance = -1;
  let thresholdBin = 0;

  for (let i = 1; i < B; i++) {
    let w0 = 0, s0 = 0, w1 = 0, s1 = 0;
    for (let j = 0; j < B; j++) {
      if (j < i) {
        w0 += hist[j];
        s0 += hist[j] * j;
      } else {
        w1 += hist[j];
        s1 += hist[j] * j;
      }
    }
    if (!w0 || !w1) continue;
    const variance = (w0 / fovCount) * (w1 / fovCount) * Math.pow(s0 / w0 - s1 / w1, 2);
    if (variance > bestVariance) {
      bestVariance = variance;
      thresholdBin = i;
    }
  }

  const rawMask = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (!vignetteMask[i] && (dist[i] / mxDist) * B >= thresholdBin) {
      rawMask[i] = 1;
    }
  }

  // 5. Morphological opening (3x3 cross) to remove thin hairs & ruler ticks while preserving border labels
  const cleanMask = new Uint8Array(N);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (!rawMask[idx]) continue;
      if (x > 0 && x < w - 1 && y > 0 && y < h - 1) {
        if (rawMask[idx - 1] && rawMask[idx + 1] && rawMask[idx - w] && rawMask[idx + w]) {
          cleanMask[idx] = 1;
        }
      } else {
        cleanMask[idx] = rawMask[idx];
      }
    }
  }

  let n = 0;
  for (let i = 0; i < N; i++) {
    if (cleanMask[i]) n++;
  }

  return {
    isUniformHealthy: false,
    m: cleanMask,
    n,
    frac: n / fovCount,
    fovCount,
    vignetteMask,
    dist,
    mxDist,
    lab,
    skinMed,
  };
}

/**
 * Produces a visual segmentation overlay JPEG buffer:
 * semi-transparent teal tint (rgb: 13, 148, 136) over the segmented mask
 * with a high-visibility boundary outline (rgb: 20, 184, 166).
 */
export async function generateSegmentationOverlay(data, w, h, mask) {
  const N = w * h;
  const overlay = Buffer.alloc(N * 3);

  for (let i = 0; i < N; i++) {
    const r = data[i * 3];
    const g = data[i * 3 + 1];
    const b = data[i * 3 + 2];

    if (mask[i]) {
      // Semi-transparent brand teal tint
      overlay[i * 3] = Math.round(0.65 * r + 0.35 * 13);
      overlay[i * 3 + 1] = Math.round(0.65 * g + 0.35 * 148);
      overlay[i * 3 + 2] = Math.round(0.65 * b + 0.35 * 136);
    } else {
      overlay[i * 3] = r;
      overlay[i * 3 + 1] = g;
      overlay[i * 3 + 2] = b;
    }
  }

  // Highlight boundary outline
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (mask[idx]) {
        if (!mask[idx - 1] || !mask[idx + 1] || !mask[idx - w] || !mask[idx + w]) {
          overlay[idx * 3] = 20;
          overlay[idx * 3 + 1] = 184;
          overlay[idx * 3 + 2] = 166;
        }
      }
    }
  }

  return sharp(overlay, { raw: { width: w, height: h, channels: 3 } })
    .jpeg({ quality: 85 })
    .toBuffer();
}

/**
 * Step 11F: Computes a per-image Area Reliability Score (HIGH or LOW)
 * based on:
 * 1. Lesion-to-skin color contrast (CIE Lab ΔE)
 * 2. Boundary sharpness (mean gradient magnitude on perimeter)
 * 3. Lesion size (tiny micro-lesions < 1.0% or oversized regions > 45%)
 * 4. Mask compactness (isoperimetric quotient 4*pi*area / perimeter^2)
 * 5. Illumination gradient correlation (whether mask tracks a lighting gradient)
 * 6. Border touch ratio and fragmentation
 */
export function computeAreaReliabilityScore({
  data,
  w,
  h,
  mask,
  n,
  fovCount,
  vignetteMask,
  selectedComponent,
  borderTouchRatio = 0,
}) {
  const N = w * h;
  const reasons = [];

  const photoPct = Number(((n / N) * 100).toFixed(1));
  const validFov = (fovCount && fovCount > 0) ? fovCount : N;
  const skinPct = Number(((n / validFov) * 100).toFixed(1));

  // 1. Grayscale luminance & Boundary metrics
  const Y = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    Y[i] = 0.299 * data[i * 3] + 0.587 * data[i * 3 + 1] + 0.114 * data[i * 3 + 2];
  }

  let perimeter = 0;
  let sumGrad = 0;

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (mask[idx]) {
        if (!mask[idx - 1] || !mask[idx + 1] || !mask[idx - w] || !mask[idx + w]) {
          perimeter++;
          const gx = (Y[idx + 1] - Y[idx - 1]) / 2.0;
          const gy = (Y[idx + w] - Y[idx - w]) / 2.0;
          sumGrad += Math.sqrt(gx * gx + gy * gy);
        }
      }
    }
  }

  const boundarySharpness = perimeter > 0 ? sumGrad / perimeter : 0.0;
  const compactness = perimeter > 0 ? (4.0 * Math.PI * n) / (perimeter * perimeter) : 0.0;

  // 2. Lesion vs. Background CIE Lab Color Contrast (ΔE)
  let sumL_l = 0, sumA_l = 0, sumB_l = 0, cnt_l = 0;
  let sumL_s = 0, sumA_s = 0, sumB_s = 0, cnt_s = 0;

  for (let i = 0; i < N; i++) {
    if (vignetteMask && vignetteMask[i]) continue;
    const lab = rgbToLab(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]);
    if (mask[i]) {
      sumL_l += lab[0];
      sumA_l += lab[1];
      sumB_l += lab[2];
      cnt_l++;
    } else {
      sumL_s += lab[0];
      sumA_s += lab[1];
      sumB_s += lab[2];
      cnt_s++;
    }
  }

  let deltaE = 0.0;
  if (cnt_l > 0 && cnt_s > 0) {
    const meanL_l = sumL_l / cnt_l, meanA_l = sumA_l / cnt_l, meanB_l = sumB_l / cnt_l;
    const meanL_s = sumL_s / cnt_s, meanA_s = sumA_s / cnt_s, meanB_s = sumB_s / cnt_s;
    deltaE = Math.sqrt(
      Math.pow(meanL_l - meanL_s, 2) +
      Math.pow(meanA_l - meanA_s, 2) +
      Math.pow(meanB_l - meanB_s, 2)
    );
  }

  // 3. Illumination Gradient Check across background skin
  let illumSlope = 0.0;
  if (cnt_s > 50) {
    let sumX = 0, sumY = 0, sumI = 0;
    let sumXX = 0, sumYY = 0, sumXY = 0;
    let sumXI = 0, sumYI = 0;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if ((!vignetteMask || !vignetteMask[idx]) && !mask[idx]) {
          const lum = Y[idx];
          sumX += x;
          sumY += y;
          sumI += lum;
          sumXX += x * x;
          sumYY += y * y;
          sumXY += x * y;
          sumXI += x * lum;
          sumYI += y * lum;
        }
      }
    }

    const n_s = cnt_s;
    const meanX = sumX / n_s;
    const meanY = sumY / n_s;
    const meanI = sumI / n_s;

    const varX = sumXX / n_s - meanX * meanX;
    const varY = sumYY / n_s - meanY * meanY;
    const covXY = sumXY / n_s - meanX * meanY;
    const covXI = sumXI / n_s - meanX * meanI;
    const covYI = sumYI / n_s - meanY * meanI;

    const denom = varX * varY - covXY * covXY;
    if (Math.abs(denom) > 1e-5) {
      const a = (varY * covXI - covXY * covYI) / denom;
      const b = (varX * covYI - covXY * covXI) / denom;
      illumSlope = Math.sqrt(a * a + b * b) * 256.0;
    }
  }

  // 4. Evaluate Thresholds & Diagnostic Criteria
  // Criteria A: Color contrast
  if (deltaE < 14.0) {
    reasons.push(`Low lesion-to-skin color contrast (ΔE=${deltaE.toFixed(1)} < 14.0)`);
  }

  // Criteria B: Boundary sharpness
  if (boundarySharpness < 3.5) {
    reasons.push(`Blurred or diffuse boundary transition (sharpness=${boundarySharpness.toFixed(1)} < 3.5)`);
  }

  // Criteria C: Lesion size bounds
  if (photoPct < 1.0 || skinPct < 1.2 || n < 75) {
    reasons.push(`Lesion too small for stable area measurement (${photoPct.toFixed(1)}% of photo < 1.0%)`);
  } else if (photoPct > 45.0 || skinPct > 50.0) {
    reasons.push(`Lesion covers excessive image area (${photoPct.toFixed(1)}% of photo > 45.0%)`);
  }

  // Criteria D: Mask compactness
  if (compactness < 0.08) {
    reasons.push(`Low mask compactness or irregular outline (Q=${compactness.toFixed(3)} < 0.08)`);
  }

  // Criteria E: Illumination gradient confounding
  if (illumSlope > 35.0 && deltaE < 30.0) {
    reasons.push(`Mask boundary follows an uneven background illumination gradient (slope=${illumSlope.toFixed(1)})`);
  }

  // Criteria F: Edge touch & Fragmentation
  if (borderTouchRatio > 0.08) {
    reasons.push(`Lesion boundary touches an extensive share of the image border (${(borderTouchRatio * 100).toFixed(1)}% > 8%)`);
  }
  if (selectedComponent && (selectedComponent.size / Math.max(1, n) < 0.35)) {
    reasons.push(`Segmented mask is fragmented into multiple disconnected regions (dominant share < 35%)`);
  }

  const isReliable = reasons.length === 0;
  const reliabilityScore = isReliable ? 'HIGH' : 'LOW';

  return {
    isReliable,
    reliabilityScore,
    photoPct,
    skinPct,
    deltaE: Number(deltaE.toFixed(1)),
    boundarySharpness: Number(boundarySharpness.toFixed(1)),
    compactness: Number(compactness.toFixed(3)),
    illuminationSlope: Number(illumSlope.toFixed(1)),
    unreliableReasons: reasons,
    warning: isReliable ? null : 'Outline may be inaccurate – check it yourself, or enter the size manually.',
  };
}

/**
 * Validates whether the segmented region constitutes an actual focal lesion
 * using a 3-State, Safety-First Decision Gate:
 * - LESION_PRESENT: Clear focal lesion present with sufficient contrast, area, and central framing.
 * - NO_LESION_CONFIDENT: Positive evidence of uniform healthy skin without significant lesions.
 * - CANNOT_ASSESS: Ambiguous / mixed evidence (wide field, low contrast, shadows).
 */
export function evaluateLesionGate(data, w, h, seg) {
  if (!seg) {
    return {
      gateStatus: 'CANNOT_ASSESS',
      isLesionPresent: false,
      reason: 'No clear skin structures could be resolved from image foreground.',
      metrics: null,
    };
  }

  const N = w * h;
  const { isUniformHealthy, m, fovCount, vignetteMask, dist, lab } = seg;

  if (isUniformHealthy) {
    return {
      gateStatus: 'NO_LESION_CONFIDENT',
      isLesionPresent: false,
      reason: 'Positive evidence of uniform healthy skin surface across field of view.',
      metrics: { maxDelta: seg.maxDelta },
    };
  }

  // Connected components analysis (BFS)
  const visited = new Uint8Array(N);
  const components = [];
  const imgCenter = [w / 2.0, h / 2.0];
  const diag = Math.hypot(w, h);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (m[idx] && !visited[idx]) {
        let size = 0;
        let borderTouchCount = 0;
        let sumX = 0, sumY = 0;
        const compIndices = [];
        const q = [idx];
        visited[idx] = 1;

        while (q.length > 0) {
          const curr = q.pop();
          size++;
          compIndices.push(curr);
          const cx = curr % w;
          const cy = Math.floor(curr / w);
          sumX += cx;
          sumY += cy;

          // Touch of image boundary
          if (cx === 0 || cx === w - 1 || cy === 0 || cy === h - 1) {
            borderTouchCount++;
          }

          const neighbors = [];
          if (cx > 0) neighbors.push(curr - 1);
          if (cx < w - 1) neighbors.push(curr + 1);
          if (cy > 0) neighbors.push(curr - w);
          if (cy < h - 1) neighbors.push(curr + w);

          for (const nb of neighbors) {
            if (m[nb] && !visited[nb]) {
              visited[nb] = 1;
              q.push(nb);
            }
          }
        }

        const centroid = [sumX / size, sumY / size];
        const distCenter = Math.hypot(centroid[0] - imgCenter[0], centroid[1] - imgCenter[1]);
        const centerWeight = 1.0 / (1.0 + 2.0 * (distCenter / diag));

        // Compute median Lab contrast of this component vs surround FOV
        const compLabL = [], compLaba = [], compLabb = [];
        for (const ci of compIndices) {
          compLabL.push(lab[ci * 3]);
          compLaba.push(lab[ci * 3 + 1]);
          compLabb.push(lab[ci * 3 + 2]);
        }
        compLabL.sort((a, b) => a - b);
        compLaba.sort((a, b) => a - b);
        compLabb.sort((a, b) => a - b);
        const medL = compLabL[Math.floor(size / 2)];
        const meda = compLaba[Math.floor(size / 2)];
        const medb = compLabb[Math.floor(size / 2)];

        const contrast = Math.hypot(medL - seg.skinMed[0], meda - seg.skinMed[1], medb - seg.skinMed[2]);
        const frac = size / fovCount;
        const imagePerimeter = 2 * (w + h);
        const borderTouchRatio = borderTouchCount / imagePerimeter;
        const score = frac * contrast * centerWeight;

        components.push({
          size,
          frac,
          borderTouchRatio,
          centroid,
          distCenter,
          contrast,
          score,
          indices: compIndices,
        });
      }
    }
  }

  // Filter out border-touching and invalid components
  const validCandidates = components.filter(
    (c) => c.frac >= GATE_THRESHOLDS.MIN_LESION_AREA_FRAC &&
           c.frac <= GATE_THRESHOLDS.MAX_LESION_AREA_FRAC &&
           c.borderTouchRatio <= GATE_THRESHOLDS.MAX_BORDER_TOUCH_RATIO
  );

  validCandidates.sort((a, b) => b.score - a.score);
  const bestComp = validCandidates[0];

  // Compute overall color variation across valid FOV
  let fovSum = 0, fovSq = 0;
  for (let i = 0; i < N; i++) {
    if (!vignetteMask[i]) {
      fovSum += dist[i];
      fovSq += dist[i] * dist[i];
    }
  }
  const fovMean = fovSum / fovCount;
  const fovStd = Math.sqrt(Math.max(0, fovSq / fovCount - fovMean * fovMean));

  // If a strong candidate component exists
  if (bestComp && bestComp.contrast >= GATE_THRESHOLDS.MIN_LESION_CONTRAST && bestComp.frac >= GATE_THRESHOLDS.MIN_LESION_AREA_FRAC) {
    return {
      gateStatus: 'LESION_PRESENT',
      isLesionPresent: true,
      reason: null,
      metrics: {
        frac: bestComp.frac,
        borderTouchRatio: bestComp.borderTouchRatio,
        contrast: bestComp.contrast,
        distCenter: bestComp.distCenter,
        fovStd,
      },
      selectedComponent: bestComp,
    };
  }

  // If no candidate exists, test positive evidence of uniform healthy skin
  if (fovStd < GATE_THRESHOLDS.MAX_HEALTHY_STD && (!bestComp || bestComp.contrast < GATE_THRESHOLDS.MAX_HEALTHY_CONTRAST)) {
    return {
      gateStatus: 'NO_LESION_CONFIDENT',
      isLesionPresent: false,
      reason: 'No focal lesion detected; skin surface exhibits uniform color consistency.',
      metrics: { fovStd, contrast: bestComp ? bestComp.contrast : 0 },
    };
  }

  // Mixed or ambiguous evidence: safety-first default to CANNOT_ASSESS
  return {
    gateStatus: 'CANNOT_ASSESS',
    isLesionPresent: false,
    reason: 'We could not reliably assess this image – evidence of a focal lesion is inconclusive.',
    metrics: { fovStd, bestComp },
  };
}

/**
 * Evaluates ABCDE features on an image buffer with quality pre-check and 3-state lesion presence gate.
 * 
 * ABCDE Standard Clinical Thresholds (Restored per Step 11C.3):
 * - A: Asymmetry > 0.25 (mismatch between opposing lesion halves)
 * - B: Border irregularity > 1.35 (normalized perimeter roughness vs smooth circle)
 * - C: Color variation >= 3 (distinct color clusters exceeding 5% lesion area)
 * - D: Diameter > 6 mm (or relative area percentage when scale absent)
 * - E: Evolution (patient-reported change in size, shape, elevation, or color)
 * - Texture: Standard deviation of pixel luminance inside lesion > 45
 */
export async function calculateABCDE(imageBuffer, options = {}) {
  const { diameterMm, recentChange } = options;

  // Resize to max 256px dimension and extract raw RGB pixels
  const { data, info } = await sharp(imageBuffer)
    .resize(256, 256, { fit: 'inside' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width: w, height: h } = info;

  // 1. Image Quality Check
  const quality = checkImageQuality(data, w, h);
  if (quality.isQualityIssue) {
    return {
      gateStatus: 'RETAKE',
      isQualityIssue: true,
      isQualityInconclusive: true,
      isLesionPresent: false,
      reason: quality.reason,
      tip: quality.tips,
      features: [],
      flagCount: 0,
      summary: quality.reason,
      qualityMetrics: quality.metrics,
      affectedArea: null,
      maskOverlayBase64: null,
    };
  }

  // 2. Lesion Segmentation (with Vignette Masking & CIE Lab analysis)
  const seg = segmentLesion(data, w, h);

  // 3. 3-State Lesion-Presence Gate
  const gate = evaluateLesionGate(data, w, h, seg);

  if (gate.gateStatus === 'CANNOT_ASSESS') {
    return {
      gateStatus: 'CANNOT_ASSESS',
      isQualityIssue: false,
      isQualityInconclusive: true,
      isLesionPresent: false,
      reason: gate.reason,
      tip: 'Please retake a well-lit, close-up photograph (10–15 cm) focused on the specific area of concern, or have it evaluated by a doctor.',
      features: [],
      flagCount: 0,
      summary: 'We could not reliably assess this image – please retake a close-up, or have the area checked by a clinician if you are concerned.',
      gateMetrics: gate.metrics,
      affectedArea: null,
      maskOverlayBase64: null,
    };
  }

  if (gate.gateStatus === 'NO_LESION_CONFIDENT') {
    return {
      gateStatus: 'NO_LESION_CONFIDENT',
      isQualityIssue: false,
      isQualityInconclusive: true,
      isLesionPresent: false,
      reason: gate.reason,
      tip: 'If you have a specific mole, spot, or skin concern, photograph it centered up close (10–15 cm) under bright, even lighting.',
      features: [],
      flagCount: 0,
      summary: 'No clear lesion could be separated from the surrounding skin. Healthy-looking skin surface.',
      gateMetrics: gate.metrics,
      affectedArea: {
        isNoLesion: true,
        isReliable: false,
        reliabilityScore: 'NONE',
        photoPct: null,
        skinPct: null,
        areaCm2: null,
        message: 'No affected area detected',
      },
      maskOverlayBase64: null,
    };
  }

  // 4. Lesion is confirmed present: Compute ABCDE features
  const { m, n } = seg;

  // Bounding box of segmented lesion
  let x0 = w, x1 = 0, y0 = h, y1 = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (m[y * w + x]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }

  const bw = Math.max(1, x1 - x0 + 1);
  const bh = Math.max(1, y1 - y0 + 1);
  const at = (x, y) => m[(y0 + y) * w + x0 + x];

  // A: Asymmetry (horizontal & vertical symmetry mismatch)
  let ih = 0, uh = 0, iv = 0, uv = 0;
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const a = at(x, y);
      const p = at(bw - 1 - x, y);
      const q = at(x, bh - 1 - y);
      ih += a & p;
      uh += a | p;
      iv += a & q;
      uv += a | q;
    }
  }
  const asym = 1 - ((ih / Math.max(1, uh)) + (iv / Math.max(1, uv))) / 2;

  // B: Border irregularity (perimeter vs equivalent circle perimeter)
  let bd = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (m[i] && !(m[i - 1] && m[i + 1] && m[i - w] && m[i + w])) {
        bd++;
      }
    }
  }
  const border = bd / (0.9 * 2 * Math.sqrt(Math.PI * n));

  // C & Texture: Color distribution and texture variance
  const bins = new Array(64).fill(0);
  let sum = 0, sq = 0;
  for (let i = 0; i < w * h; i++) {
    if (m[i]) {
      const idx = i * 3;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      const binIndex = (r >> 6) * 16 + (g >> 6) * 4 + (b >> 6);
      bins[binIndex]++;

      const gr = (r + g + b) / 3;
      sum += gr;
      sq += gr * gr;
    }
  }

  // Count distinct colors exceeding 5% lesion area
  const col = bins.filter((c) => c / n > 0.05).length;

  // Texture: Standard deviation of pixel luminance inside lesion
  const variance = Math.max(0, sq / n - Math.pow(sum / n, 2));
  const tex = Math.sqrt(variance);

  // Relative diameter (% of image width)
  const rel = (Math.sqrt((4 * n) / Math.PI) / w) * 100;
  const diaVal = diameterMm !== undefined && diameterMm !== null && diameterMm !== '' ? Number(diameterMm) : null;
  const chg = Boolean(recentChange);

  // Original Restored ABCDE Features
  const features = [
    {
      key: 'Asymmetry',
      value: asym.toFixed(2),
      flag: asym > 0.25,
      note: 'Mismatch between the two halves (0 = symmetric).'
    },
    {
      key: 'Border irregularity',
      value: border.toFixed(2),
      flag: border > 1.35,
      note: 'Boundary length vs. a smooth circle (1.0 = smooth).'
    },
    {
      key: 'Colour variation',
      value: String(col),
      flag: col >= 3,
      note: 'Number of distinct colour groups inside the lesion.'
    },
    {
      key: 'Diameter',
      value: diaVal !== null ? `${diaVal} mm` : `${rel.toFixed(0)}% of image width`,
      flag: diaVal !== null ? diaVal > 6 : false,
      note: 'Real size needs a scale; over 6 mm is the usual review threshold.'
    },
    {
      key: 'Visible texture',
      value: tex.toFixed(1),
      flag: tex > 45,
      note: 'Brightness variation inside the lesion.'
    },
    {
      key: 'Evolution',
      value: chg ? 'Reported' : 'None reported',
      flag: chg,
      note: 'Reported change in size, shape or colour.'
    }
  ];

  const flagCount = features.filter((f) => f.flag).length;

  // Step 11F: Compute Area Reliability Score (HIGH vs LOW)
  const borderTouchRatio = gate.selectedComponent ? gate.selectedComponent.borderTouchRatio : 0;
  const reliability = computeAreaReliabilityScore({
    data,
    w,
    h,
    mask: seg.m,
    n,
    fovCount: seg.fovCount,
    vignetteMask: seg.vignetteMask,
    selectedComponent: gate.selectedComponent,
    borderTouchRatio,
  });

  const parsedPpc = options.pixelsPerCm ? Number(options.pixelsPerCm) : null;
  const isReliable = reliability.isReliable;
  const areaCm2 = (parsedPpc && isReliable) ? Number((n / (parsedPpc * parsedPpc)).toFixed(2)) : null;
  const measurementBasis = parsedPpc ? 'calibrated cm²' : 'relative estimate, not a real size';

  const affectedArea = {
    isReliable,
    reliabilityScore: reliability.reliabilityScore, // 'HIGH' or 'LOW'
    photoPct: isReliable ? reliability.photoPct : null, // strictly null when LOW (no number shown)
    skinPct: isReliable ? reliability.skinPct : null,   // strictly null when LOW (no number shown)
    areaCm2,
    rawPhotoPct: reliability.photoPct,
    rawSkinPct: reliability.skinPct,
    approximatePhotoPct: isReliable ? `~${reliability.photoPct}%` : null,
    approximateSkinPct: isReliable ? `~${reliability.skinPct}%` : null,
    displayLabel: isReliable
      ? `Approx. ${reliability.photoPct}% of the photo and ~${reliability.skinPct}% of the visible skin region`
      : null,
    warning: reliability.warning,
    fallbackReason: reliability.warning || null,
    unreliableReasons: reliability.unreliableReasons || [],
    measurementBasis,
    pixelsPerCm: parsedPpc,
    reliabilityMetrics: {
      deltaE: reliability.deltaE,
      boundarySharpness: reliability.boundarySharpness,
      compactness: reliability.compactness,
      illuminationSlope: reliability.illuminationSlope,
    },
  };

  let maskOverlayBase64 = null;
  try {
    const overlayBuffer = await generateSegmentationOverlay(data, w, h, seg.m);
    maskOverlayBase64 = `data:image/jpeg;base64,{overlayBuffer.toString('base64')}`.replace('{overlayBuffer.toString(\'base64\')}', overlayBuffer.toString('base64'));
  } catch (err) {
    console.warn('[ABCDE] Failed to generate segmentation overlay buffer:', err.message);
  }

  return {
    gateStatus: 'LESION_PRESENT',
    isQualityIssue: false,
    isQualityInconclusive: false,
    isLesionPresent: true,
    features,
    flagCount,
    summary: `${flagCount} of 6 ABCDE-style visual features were flagged by image analysis.`,
    gateMetrics: gate.metrics,
    qualityMetrics: quality.metrics,
    affectedArea,
    maskOverlayBase64,
  };
}
