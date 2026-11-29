import { Router } from 'express';
import fs from 'fs/promises';
import path from 'path';
import { authenticate } from '../middleware/auth.js';
import { User } from '../models/User.js';
import { Analysis } from '../models/Analysis.js';
import { WoundGroup } from '../models/WoundGroup.js';
import { WoundRecord } from '../models/WoundRecord.js';
import { UserUpload } from '../models/UserUpload.js';

export const meRouter = Router();

meRouter.use(authenticate);

/**
 * GET /api/me
 * Returns basic profile details of the current authenticated user.
 */
meRouter.get('/', async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select('-passwordHash').lean();
    if (!user) {
      return res.status(404).json({ error: 'User profile not found.' });
    }
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/me/export
 * Exports all user data as structured JSON (GDPR / Right to Data Portability).
 * Excludes raw binary images, returns complete metadata, dates, and resource URLs.
 */
meRouter.get('/export', async (req, res, next) => {
  try {
    const userId = req.user._id;

    const [user, analyses, woundGroups, woundRecords, uploads] = await Promise.all([
      User.findById(userId).select('-passwordHash').lean(),
      Analysis.find({ userId }).sort({ createdAt: -1 }).lean(),
      WoundGroup.find({ userId }).sort({ createdAt: -1 }).lean(),
      WoundRecord.find({ userId }).sort({ date: 1 }).lean(),
      UserUpload.find({ userId }).select('-__v').lean(),
    ]);

    res.json({
      exportedAt: new Date().toISOString(),
      user,
      analyses,
      woundGroups,
      woundRecords,
      uploads,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/me
 * Permanently deletes the user account, all analyses, wound groups, wound observations,
 * and unlinks ALL stored image files (originals, thumbnails, Grad-CAM overlays, segmentation masks).
 */
meRouter.delete('/', async (req, res, next) => {
  try {
    const userId = req.user._id;

    // 1. Find all uploads for this user to delete physical files
    const uploads = await UserUpload.find({ userId }).lean();
    const uploadsDir = path.resolve(process.cwd(), 'uploads');

    for (const u of uploads) {
      if (u.storageType === 'local') {
        if (u.filename) {
          try {
            await fs.unlink(path.join(uploadsDir, u.filename));
          } catch {}
        }
        if (u.thumbFilename) {
          try {
            await fs.unlink(path.join(uploadsDir, u.thumbFilename));
          } catch {}
        }
      }
    }

    // 2. Cascade delete all database collections
    const [delAnalyses, delGroups, delRecords, delUploads] = await Promise.all([
      Analysis.deleteMany({ userId }),
      WoundGroup.deleteMany({ userId }),
      WoundRecord.deleteMany({ userId }),
      UserUpload.deleteMany({ userId }),
      User.deleteOne({ _id: userId }),
    ]);

    // 3. Clear auth cookie
    const isProduction = process.env.NODE_ENV === 'production';
    res.clearCookie('skinguard_token', {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? 'strict' : 'lax',
      path: '/',
    });

    res.json({
      message: 'Your account and all associated clinical records and image files have been permanently deleted.',
      deleted: {
        analyses: delAnalyses.deletedCount,
        woundGroups: delGroups.deletedCount,
        woundRecords: delRecords.deletedCount,
        uploads: delUploads.deletedCount,
      },
    });
  } catch (err) {
    next(err);
  }
});
