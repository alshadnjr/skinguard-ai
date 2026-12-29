import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { authenticate } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { Analysis } from '../models/Analysis.js';
import { getStoredImageBuffer, storePrivateOverlay, deleteStoredImageByUrl } from '../utils/imageStorage.js';
import { mlService } from '../services/mlClient.js';
import { calculateABCDE } from '../services/abcde.js';
import { getCancerCategory, computeCancerPossibility } from '../utils/cancerTypes.js';

export const analysisRouter = Router();

// Medical next action advice
export const NEXT = {
  NONE: 'The demo did not find a spot in this photo. That does not mean your skin is healthy. See a doctor about any spot that worries you.',
  RETAKE: 'Image quality is insufficient for a reliable assessment. Please retake following the camera guidance tips.',
  'NOT ASSESSED': 'We could not reliably assess this image – please retake a close-up, or have the area checked by a clinician if you are concerned.',
  LOW: 'A low demo score does not mean a spot is safe. See a doctor about any spot that worries you.',
  MODERATE: 'Some unusual visual characteristics are present. Evaluation by a dermatologist is recommended.',
  HIGH: 'Potentially concerning visual characteristics were detected. Prompt medical assessment by a dermatologist is recommended.',
};

/**
 * Combines ML inference output and ABCDE clinical features into a unified risk score.
 * Safety-First Precedence Hierarchy (Step 11D Part D):
 * 1. RETAKE (blur/lighting) -> RETAKE (no clinical risk assigned)
 * 2. CANNOT_ASSESS (ambiguous / mixed evidence) -> NOT ASSESSED
 * 3. NO_LESION_CONFIDENT (earned positive evidence of healthy skin) -> NONE
 * 4. LESION_PRESENT -> Evaluated by model + ABCDE
 */
export function evaluateRisk({ modelResult = {}, abcdeResult = {} }) {
  const { label, confidence = 0 } = modelResult;
  const { flagCount = 0, gateStatus, isQualityIssue, isLesionPresent } = abcdeResult;

  // 1. Quality issue -> RETAKE (NO risk score)
  if (gateStatus === 'RETAKE' || isQualityIssue) {
    return {
      risk: 'RETAKE',
      nextAction: NEXT.RETAKE,
    };
  }

  // 2. Ambiguous evidence or inability to resolve clear skin structures -> CANNOT_ASSESS
  if (gateStatus === 'CANNOT_ASSESS') {
    return {
      risk: 'NOT ASSESSED',
      nextAction: NEXT['NOT ASSESSED'],
    };
  }

  // 3. Positive evidence of uniform healthy skin
  if (gateStatus === 'NO_LESION_CONFIDENT' || gateStatus === 'NO_LESION' || isLesionPresent === false) {
    // If model predicts malignant with high confidence (>= 0.60) while gate says no lesion -> disagreement -> CANNOT_ASSESS
    const isMalignantConf = ['mel', 'bcc', 'akiec'].includes(label) && confidence >= 0.60;
    if (isMalignantConf) {
      return {
        risk: 'NOT ASSESSED',
        nextAction: NEXT['NOT ASSESSED'],
      };
    }
    return {
      risk: 'NONE',
      nextAction: NEXT.NONE,
    };
  }

  // 4. Lesion is confirmed present
  // If model strongly predicts healthy (>= 0.60) but gate resolved a lesion -> disagreement -> CANNOT_ASSESS
  if (label === 'healthy' && confidence >= 0.60) {
    return {
      risk: 'NOT ASSESSED',
      nextAction: NEXT['NOT ASSESSED'],
    };
  }

  const isMalignantSuspect = ['mel', 'bcc', 'akiec'].includes(label) && confidence >= 0.5;
  const isBenignConfident = ['nv', 'bkl', 'df', 'vasc'].includes(label) && confidence >= 0.6;

  let risk = 'LOW';

  if (isMalignantSuspect) {
    // Model mel/bcc/akiec with confidence >= 0.5: at least MODERATE
    // HIGH if >= 2 ABCDE flags or very high confidence (>= 0.8)
    if (flagCount >= 2 || confidence >= 0.8) {
      risk = 'HIGH';
    } else {
      risk = 'MODERATE';
    }
  } else if (isBenignConfident) {
    // Benign class with confidence >= 0.6: LOW unless >= 3 ABCDE flags (then MODERATE)
    if (flagCount >= 3) {
      risk = 'MODERATE';
    } else {
      risk = 'LOW';
    }
  } else {
    // Model inconclusive: determine risk from ABCDE flag count
    // (0-1 LOW, 2-3 MODERATE, >= 4 HIGH - never HIGH from ABCDE alone unless >= 4 flags)
    if (flagCount >= 4) {
      risk = 'HIGH';
    } else if (flagCount >= 2) {
      risk = 'MODERATE';
    } else {
      risk = 'LOW';
    }
  }

  const nextAction = NEXT[risk] || NEXT.LOW;
  return { risk, nextAction };
}

// Validation schema for creating an analysis
const createAnalysisSchema = z.object({
  imageUrl: z.string().min(1, 'imageUrl is required'),
  diameterMm: z.union([z.number().positive(), z.string(), z.null()]).optional(),
  recentChange: z.boolean().optional(),
  pixelsPerCm: z.union([z.number().positive(), z.string(), z.null()]).optional(),
});

// All analysis routes require user authentication
analysisRouter.use(authenticate);

/**
 * GET /api/analyses/compare?a=ID&b=ID
 * Compares two analysis records owned by the current user.
 */
analysisRouter.get('/compare', async (req, res, next) => {
  try {
    const { a, b } = req.query;

    if (!a || !b) {
      return res.status(400).json({ error: 'Both query parameters "a" and "b" are required for comparison.' });
    }

    if (!mongoose.Types.ObjectId.isValid(a) || !mongoose.Types.ObjectId.isValid(b)) {
      return res.status(404).json({ error: 'One or both analysis records were not found.' });
    }

    const [recordA, recordB] = await Promise.all([
      Analysis.findOne({ _id: a, userId: req.user._id }),
      Analysis.findOne({ _id: b, userId: req.user._id }),
    ]);

    if (!recordA || !recordB) {
      return res.status(404).json({ error: 'One or both analysis records were not found.' });
    }

    res.json({
      a: recordA,
      b: recordB,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/analyses
 * Lists paginated analysis records for the authenticated user (newest first).
 */
analysisRouter.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const query = { userId: req.user._id };

    const [analyses, total] = await Promise.all([
      Analysis.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Analysis.countDocuments(query),
    ]);

    res.json({
      analyses,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/analyses
 * Ingests an existing uploaded image, runs ML classification + ABCDE heuristics, and saves the analysis.
 */
analysisRouter.post('/', validateBody(createAnalysisSchema), async (req, res, next) => {
  try {
    const { imageUrl, diameterMm, recentChange, pixelsPerCm } = req.body;
    const parsedDiameter = diameterMm !== undefined && diameterMm !== null && diameterMm !== '' ? Number(diameterMm) : null;
    const parsedPixelsPerCm = pixelsPerCm !== undefined && pixelsPerCm !== null && pixelsPerCm !== '' ? Number(pixelsPerCm) : null;

    // 1. Retrieve the private stored image buffer from the upload storage
    const { buffer, filename, uploadRecord } = await getStoredImageBuffer(req.user._id, imageUrl);

    // 2. Execute parallel ML inference and ABCDE extraction
    const [mlResult, abcdeResult] = await Promise.all([
      mlService.predictLesion(buffer, filename),
      calculateABCDE(buffer, { diameterMm: parsedDiameter, recentChange, pixelsPerCm: parsedPixelsPerCm }),
    ]);

    // 3. Save Grad-CAM heatmap as private image file if returned
    let gradcamUrl = '';
    if (mlResult.gradcam_image_base64) {
      gradcamUrl = await storePrivateOverlay({
        userId: req.user._id,
        base64Data: mlResult.gradcam_image_base64,
        prefix: 'gradcam',
        reqHost: req.get('host'),
        reqProtocol: req.protocol,
      });
    }

    // Step 11E: Save lesion segmentation mask overlay if returned
    let maskOverlayUrl = '';
    if (abcdeResult.maskOverlayBase64) {
      maskOverlayUrl = await storePrivateOverlay({
        userId: req.user._id,
        base64Data: abcdeResult.maskOverlayBase64,
        prefix: 'lesion_mask',
        reqHost: req.get('host'),
        reqProtocol: req.protocol,
      });
    }

    // 4. Combine into final risk score and next clinical action
    const { risk, nextAction } = evaluateRisk({ modelResult: mlResult, abcdeResult });

    // Step 11 & 11B: Cancer Category and Cancer Possibility calculation
    const categoryInfo = getCancerCategory(mlResult.label);
    let category = categoryInfo.category;

    const cancerPossibility = computeCancerPossibility({
      modelResult: mlResult,
      isLesionPresent: abcdeResult.isLesionPresent !== false && risk !== 'NONE' && risk !== 'RETAKE' && risk !== 'NOT ASSESSED',
    });

    // Derive readable summary text
    let summary = '';
    if (risk === 'RETAKE') {
      category = 'Image quality insufficient';
      summary = `${abcdeResult.summary || 'Image quality insufficient for assessment.'} ${nextAction}`;
    } else if (risk === 'NOT ASSESSED') {
      category = 'Unable to reliably assess image';
      summary = `${abcdeResult.summary || 'Image evidence was inconclusive for a definitive focal lesion.'} ${nextAction}`;
    } else if (risk === 'NONE') {
      category = 'No lesion detected / healthy-looking skin';
      summary = `No lesion or wound detected. Healthy-looking skin surface. ${nextAction}`;
    } else if (mlResult.label === 'inconclusive') {
      category = 'Inconclusive pattern';
      summary = `Screening model was inconclusive. ${abcdeResult.flagCount} of 6 visual ABCDE features flagged. ${nextAction}`;
    } else {
      const confStr = mlResult.confidence ? `${(mlResult.confidence * 100).toFixed(1)}%` : '';
      summary = `Model pattern consistent with ${categoryInfo.plainName || mlResult.label} ${confStr} (${abcdeResult.flagCount} of 6 ABCDE features flagged). ${nextAction}`;
    }

    // Determine thumbnail URL
    const thumbUrl = uploadRecord.thumbFilename ? `/api/uploads/${uploadRecord.thumbFilename}` : imageUrl;

    // 5. Persist analysis to database
    const analysis = await Analysis.create({
      userId: req.user._id,
      imageUrl,
      thumbUrl,
      gradcamUrl,
      maskOverlayUrl,
      affectedArea: abcdeResult.affectedArea,
      pixelsPerCm: parsedPixelsPerCm,
      risk,
      category,
      summary,
      nextAction,
      modelResult: mlResult,
      cancerPossibility,
      abcdeFeatures: abcdeResult.features,
      qualityScore: abcdeResult.qualityMetrics?.blurVariance ?? null,
      fairnessNotice: mlResult.fairness_notice,
    });

    res.status(201).json(analysis);
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/analyses/:id
 */
analysisRouter.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ error: 'Analysis record not found.' });
    }

    const analysis = await Analysis.findOne({ _id: id, userId: req.user._id });
    if (!analysis) {
      return res.status(404).json({ error: 'Analysis record not found.' });
    }

    // Delete stored images (main image, thumbnail, gradcam, mask overlay)
    await Promise.all([
      deleteStoredImageByUrl(req.user._id, analysis.imageUrl),
      deleteStoredImageByUrl(req.user._id, analysis.thumbUrl),
      deleteStoredImageByUrl(req.user._id, analysis.gradcamUrl),
      deleteStoredImageByUrl(req.user._id, analysis.maskOverlayUrl),
    ]);

    await Analysis.deleteOne({ _id: id });

    res.json({ message: 'Analysis record and associated images deleted successfully.' });
  } catch (err) {
    next(err);
  }
});
