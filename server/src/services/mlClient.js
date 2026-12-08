const rawMlUrl = (process.env.ML_SERVICE_URL || 'http://localhost:8000').replace(/\/+$/, '');
const ML_SERVICE_URL = rawMlUrl.startsWith('http://') || rawMlUrl.startsWith('https://')
  ? rawMlUrl
  : rawMlUrl.includes(':')
  ? `http://${rawMlUrl}`
  : `https://${rawMlUrl}`;
const ML_API_KEY = process.env.ML_API_KEY || 'skinguard_shared_ml_secret_key_change_in_production';
const TIMEOUT_MS = 45000; // 45-second timeout to tolerate free-tier cold starts

/**
 * Executes a fetch request with timeout and 1 retry on network/transient failures.
 */
async function fetchWithRetry(url, options, maxRetries = 1) {
  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });

      clearTimeout(timer);

      // If service is temporarily degraded/unavailable (503), throw immediately
      if (response.status === 503) {
        const err = new Error('ML inference service is currently degraded or model is not loaded (503).');
        err.status = 503;
        throw err;
      }

      if (!response.ok) {
        let errorDetail = `ML service responded with status ${response.status}`;
        try {
          const body = await response.json();
          if (body.detail) errorDetail = body.detail;
        } catch {}
        const err = new Error(errorDetail);
        err.status = response.status >= 500 ? 503 : response.status;
        throw err;
      }

      return await response.json();
    } catch (err) {
      lastError = err;
      // Do not retry client errors (4xx)
      if (err.status && err.status >= 400 && err.status < 500) {
        throw err;
      }
      if (attempt < maxRetries) {
        // Short pause before 1 single retry
        await new Promise((r) => setTimeout(r, 500));
      }
    }
  }

  // If retries exhausted or network failed
  const friendlyError = new Error(
    'The AI analysis service is currently unavailable. Please check that the ML service is running and try again.'
  );
  friendlyError.status = 503;
  friendlyError.originalError = lastError?.message;
  throw friendlyError;
}

/**
 * Calls POST /predict on the FastAPI ML service.
 * @param {Buffer} imageBuffer Raw image buffer
 * @param {string} filename Name for multipart form data
 * @returns {Promise<object>} Model inference result with Grad-CAM and uncertainty
 */
export async function predictLesion(imageBuffer, filename = 'lesion.jpg') {
  const form = new FormData();
  const blob = new Blob([imageBuffer], { type: 'image/jpeg' });
  form.append('image', blob, filename);

  const url = `${ML_SERVICE_URL}/predict`;
  return await fetchWithRetry(url, {
    method: 'POST',
    headers: {
      'x-api-key': ML_API_KEY,
    },
    body: form,
  });
}

/**
 * Calls POST /segment-wound on the FastAPI ML service.
 * @param {Buffer} imageBuffer Raw image buffer
 * @param {number|null} pixelsPerCm Calibration factor in pixels per cm
 * @param {string} filename Name for multipart form data
 * @returns {Promise<object>} Segmentation result with relative % or calibrated area and mask overlay
 */
export async function segmentWound(imageBuffer, pixelsPerCm = null, filename = 'wound.jpg') {
  const form = new FormData();
  const blob = new Blob([imageBuffer], { type: 'image/jpeg' });
  form.append('image', blob, filename);

  let url = `${ML_SERVICE_URL}/segment-wound`;
  if (pixelsPerCm) {
    url += `?pixels_per_cm=${encodeURIComponent(pixelsPerCm)}`;
  }

  return await fetchWithRetry(url, {
    method: 'POST',
    headers: {
      'x-api-key': ML_API_KEY,
    },
    body: form,
  });
}

/**
 * Checks connectivity and health of the ML microservice.
 */
export async function checkMLHealth() {
  try {
    const res = await fetch(`${ML_SERVICE_URL}/health`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return { healthy: false, status: res.status };
    const data = await res.json();
    return { healthy: true, data };
  } catch (err) {
    return { healthy: false, error: err.message };
  }
}

export const mlService = {
  predictLesion,
  segmentWound,
  checkMLHealth,
};

