import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { authenticate } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { WoundRecord } from '../models/WoundRecord.js';
import { WoundGroup } from '../models/WoundGroup.js';
import { getStoredImageBuffer, storePrivateOverlay, deleteStoredImageByUrl } from '../utils/imageStorage.js';
import { mlService } from '../services/mlClient.js';

export const woundRouter = Router();

const createWoundRecordSchema = z.object({
  woundGroupId: z.string().min(1, 'woundGroupId is required'),
  imageUrl: z.string().min(1, 'imageUrl is required'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
  stage: z.string().min(1, 'Healing stage is required'),
  signs: z.array(z.string()).optional().default([]),
  notes: z.string().optional().default(''),
  areaCm2: z.union([z.number().positive(), z.string(), z.null()]).optional(),
  pixelsPerCm: z.union([z.number().positive(), z.string(), z.null()]).optional(),
});

woundRouter.use(authenticate);

/**
 * POST /api/wounds
 * Ingests a new wound observation entry, executes automated segmentation, and stores measurements.
 */
woundRouter.post('/', validateBody(createWoundRecordSchema), async (req, res, next) => {
  try {
    const { woundGroupId, imageUrl, date, stage, signs = [], notes = '', areaCm2, pixelsPerCm } = req.body;

    // 1. Verify woundGroupId exists and belongs to the authenticated user
    if (mongoose.Types.ObjectId.isValid(woundGroupId)) {
      const groupExists = await WoundGroup.findOne({ _id: woundGroupId, userId: req.user._id });
      if (!groupExists) {
        return res.status(404).json({ error: 'Wound group not found or access denied.' });
      }
    }

    // 2. Date validation: record date cannot be in the future
    const todayStr = new Date().toISOString().slice(0, 10);
    if (date > todayStr) {
      return res.status(400).json({ error: 'Wound record date cannot be in the future.' });
    }

    // 3. Reject duplicate uploads of the same file within the same group on the same date
    const duplicate = await WoundRecord.findOne({
      userId: req.user._id,
      woundGroupId: String(woundGroupId),
      date,
      imageUrl,
    });
    if (duplicate) {
      return res.status(409).json({
        error: 'A record with this image and date already exists for this wound group.',
      });
    }

    // 4. Retrieve private image buffer from upload storage
    const { buffer, filename } = await getStoredImageBuffer(req.user._id, imageUrl);

    const parsedPixelsPerCm =
      pixelsPerCm !== undefined && pixelsPerCm !== null && pixelsPerCm !== '' ? Number(pixelsPerCm) : null;
    const manualArea = areaCm2 !== undefined && areaCm2 !== null && areaCm2 !== '' ? Number(areaCm2) : null;

    // 5. Call FastAPI wound segmentation microservice
    let segRes = { success: false, area_pixels: 0, area_pct_of_image: 0, mask_overlay_base64: null, area_cm2: null };
    try {
      segRes = await mlService.segmentWound(buffer, parsedPixelsPerCm, filename);
    } catch (err) {
      // Gracefully handle ML segmentation failures: still allow manual recording if provided
      console.warn('Wound segmentation call warning:', err.message);
    }

    // 6. Save mask overlay as a private image file if returned
    let maskOverlayUrl = '';
    if (segRes.mask_overlay_base64) {
      maskOverlayUrl = await storePrivateOverlay({
        userId: req.user._id,
        base64Data: segRes.mask_overlay_base64,
        prefix: 'wound_mask',
        reqHost: req.get('host'),
        reqProtocol: req.protocol,
      });
    }

    // 7. Determine measurement basis and surface area
    const isAutoSuccessful = Boolean(segRes.success && segRes.area_pixels > 0);
    const rawAutoPct = segRes.area_pct_of_image ?? 0;

    // Evaluate reliability of automated segmentation
    const isAutoTooSmall = rawAutoPct < 1.0;
    const isAutoTooLarge = rawAutoPct > 48.0;
    const isAutoReliable = isAutoSuccessful && !isAutoTooSmall && !isAutoTooLarge;
    const _reliabilityScore = isAutoReliable ? 'HIGH' : 'LOW';

    let finalAreaCm2 = null;
    let autoAreaPct = null;
    let measurementBasis = 'relative estimate';

    if (manualArea !== null && !isNaN(manualArea)) {
      // Manual entry provided: manual measurement is source of truth
      finalAreaCm2 = manualArea;
      measurementBasis = 'measured cm²';
      autoAreaPct = rawAutoPct || 0;
    } else if (isAutoReliable && segRes.area_cm2 !== null && segRes.area_cm2 !== undefined) {
      finalAreaCm2 = segRes.area_cm2;
      measurementBasis = 'calibrated cm²';
      autoAreaPct = rawAutoPct;
    } else if (isAutoReliable) {
      finalAreaCm2 = null;
      measurementBasis = 'relative estimate';
      autoAreaPct = rawAutoPct;
    } else {
      // LOW reliability without manual measurement: suppress numerical area
      finalAreaCm2 = null;
      autoAreaPct = null;
      measurementBasis = 'unreliable outline';
    }

    // 8. Persist wound record
    const woundRecord = await WoundRecord.create({
      userId: req.user._id,
      woundGroupId: String(woundGroupId),
      imageUrl,
      date,
      stage,
      signs,
      notes,
      areaCm2: finalAreaCm2,
      autoAreaPct,
      pixelsPerCm: parsedPixelsPerCm,
      measurementBasis,
      maskOverlayUrl,
      isReliable: isAutoReliable || (manualArea !== null),
      reliabilityScore: (manualArea !== null || isAutoReliable) ? 'HIGH' : 'LOW',
    });

    res.status(201).json(woundRecord);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/wounds
 * Lists records for a given woundGroupId, ordered chronologically ascending.
 */
woundRouter.get('/', async (req, res, next) => {
  try {
    const { woundGroupId } = req.query;

    const query = { userId: req.user._id };
    if (woundGroupId) {
      query.woundGroupId = String(woundGroupId);
    }

    const wounds = await WoundRecord.find(query).sort({ date: 1, createdAt: 1 }).lean();
    res.json({ wounds });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/wounds/:id
 * Deletes an individual wound observation record and its stored images (owner only; 404 for other users).
 */
woundRouter.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ error: 'Wound record not found.' });
    }

    const record = await WoundRecord.findOne({ _id: id, userId: req.user._id });
    if (!record) {
      return res.status(404).json({ error: 'Wound record not found.' });
    }

    // Delete stored images (main wound photo and segmentation mask overlay)
    await Promise.all([
      deleteStoredImageByUrl(req.user._id, record.imageUrl),
      deleteStoredImageByUrl(req.user._id, record.maskOverlayUrl),
    ]);

    await WoundRecord.deleteOne({ _id: id });

    res.json({ message: 'Wound record and associated images deleted successfully.' });
  } catch (err) {
    next(err);
  }
});
