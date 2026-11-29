import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { authenticate } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { WoundGroup } from '../models/WoundGroup.js';
import { WoundRecord } from '../models/WoundRecord.js';
import { deleteStoredImageByUrl } from '../utils/imageStorage.js';

export const woundGroupRouter = Router();

const createGroupSchema = z.object({
  name: z.string().trim().min(1, 'Group name is required').max(100),
  location: z.string().trim().max(100).optional(),
});

woundGroupRouter.use(authenticate);

/**
 * POST /api/wound-groups
 * Creates a new tracking group for a distinct wound site.
 */
woundGroupRouter.post('/', validateBody(createGroupSchema), async (req, res, next) => {
  try {
    const { name, location = '' } = req.body;

    const group = await WoundGroup.create({
      userId: req.user._id,
      name,
      location,
    });

    res.status(201).json(group);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/wound-groups
 * Lists all wound tracking groups for the authenticated user.
 */
woundGroupRouter.get('/', async (req, res, next) => {
  try {
    const groups = await WoundGroup.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean();

    // Attach count of records for each group
    const groupIds = groups.map((g) => g._id);
    const counts = await WoundRecord.aggregate([
      { $match: { woundGroupId: { $in: groupIds.map(String) }, userId: req.user._id } },
      { $group: { _id: '$woundGroupId', count: { $sum: 1 } } },
    ]);

    const countMap = {};
    counts.forEach((c) => {
      countMap[c._id] = c.count;
    });

    const enriched = groups.map((g) => ({
      ...g,
      recordsCount: countMap[String(g._id)] || 0,
    }));

    res.json({ woundGroups: enriched });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/wound-groups/:id/trend
 * Computes longitudinal healing trajectory, percentage change, warning signs, and chart data.
 */
woundGroupRouter.get('/:id/trend', async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ error: 'Wound group not found.' });
    }

    const group = await WoundGroup.findOne({ _id: id, userId: req.user._id });
    if (!group) {
      return res.status(404).json({ error: 'Wound group not found.' });
    }

    // Retrieve all records for this group, sorted chronologically ascending
    const records = await WoundRecord.find({
      woundGroupId: String(id),
      userId: req.user._id,
    })
      .sort({ date: 1, createdAt: 1 })
      .lean();

    // Insufficient records (< 2)
    if (records.length < 2) {
      const singleStage = records.length === 1 ? records[0].stage : null;
      const singleSigns = records.length === 1 ? records[0].signs || [] : [];
      return res.json({
        trend: 'insufficient',
        percentChange: 0,
        measurementBasis: 'relative estimate',
        message: 'At least 2 records are required to assess healing trend.',
        clinicalReviewRecommended: false,
        warningSigns: singleSigns,
        latestStage: singleStage,
        series: records.map((r) => ({
          date: r.date,
          value: r.areaCm2 ?? r.autoAreaPct ?? 0,
          stage: r.stage,
        })),
        recordsCount: records.length,
        group,
      });
    }

    // Determine metric basis: use areaCm2 if ALL records have it, else autoAreaPct
    const allHaveAreaCm2 = records.every(
      (r) => r.areaCm2 !== null && r.areaCm2 !== undefined && !isNaN(r.areaCm2)
    );

    const metricKey = allHaveAreaCm2 ? 'areaCm2' : 'autoAreaPct';
    const measurementBasis = allHaveAreaCm2
      ? records.every((r) => r.measurementBasis === 'calibrated cm²')
        ? 'calibrated cm²'
        : 'measured cm²'
      : 'relative estimate';

    // Filter to records with valid numeric measurement
    const measuredRecords = records.filter(
      (r) => r[metricKey] !== null && r[metricKey] !== undefined && !isNaN(r[metricKey]) && Number(r[metricKey]) > 0
    );

    let percentChange = 0;
    let trend = 'stable';
    let message = 'Wound size is relatively unchanged.';

    if (measuredRecords.length < 2) {
      trend = 'insufficient';
      message = 'At least 2 measurable observations (or manual cm² entries) are required for trend evaluation.';
    } else {
      const firstVal = Number(measuredRecords[0][metricKey]) || 0;
      const lastVal = Number(measuredRecords[measuredRecords.length - 1][metricKey]) || 0;
      if (firstVal > 0) {
        percentChange = Math.round(((lastVal - firstVal) / firstVal) * 100);
      }
    }
    if (percentChange <= -10) {
      trend = 'decreasing';
      message = 'Wound area is decreasing, consistent with normal tissue healing.';
    } else if (percentChange >= 10) {
      trend = 'increasing';
      message = 'Warning: Wound size is expanding. Clinical review advised.';
    }

    // Warning signs union across all timeline records
    const warningSigns = Array.from(new Set(records.flatMap((r) => r.signs || [])));

    // Specific critical signs that override trend and mandate clinical review
    const criticalSigns = ['Wound does not heal', 'Increasing wound size', 'Reopening after healing'];
    const hasCriticalSign = warningSigns.some((s) => criticalSigns.includes(s));

    let clinicalReviewRecommended = trend === 'increasing' || hasCriticalSign;
    if (hasCriticalSign) {
      message += ' Critical warning signs are present (e.g. failure to heal, expansion, or reopening); clinical medical review is recommended.';
    }

    const latestStage = records[records.length - 1].stage;

    const series = records.map((r) => ({
      date: r.date,
      value: r[metricKey],
      stage: r.stage,
      areaCm2: r.areaCm2,
      autoAreaPct: r.autoAreaPct,
      measurementBasis: r.measurementBasis,
    }));

    res.json({
      trend,
      percentChange,
      measurementBasis,
      message,
      clinicalReviewRecommended,
      warningSigns,
      latestStage,
      series,
      recordsCount: records.length,
      group,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/wound-groups/:id
 * Deletes a wound group and all linked records + images (owner only; 404 for other users).
 */
woundGroupRouter.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ error: 'Wound group not found.' });
    }

    const group = await WoundGroup.findOne({ _id: id, userId: req.user._id });
    if (!group) {
      return res.status(404).json({ error: 'Wound group not found.' });
    }

    // Find and delete all associated records
    const records = await WoundRecord.find({ woundGroupId: String(id), userId: req.user._id });
    for (const r of records) {
      await Promise.all([
        deleteStoredImageByUrl(req.user._id, r.imageUrl),
        deleteStoredImageByUrl(req.user._id, r.maskOverlayUrl),
      ]);
    }

    await WoundRecord.deleteMany({ woundGroupId: String(id), userId: req.user._id });
    await WoundGroup.deleteOne({ _id: id });

    res.json({ message: 'Wound group and associated records deleted successfully.' });
  } catch (err) {
    next(err);
  }
});

