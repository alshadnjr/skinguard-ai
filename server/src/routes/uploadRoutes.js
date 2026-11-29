import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs/promises';
import rateLimit from 'express-rate-limit';
import { authenticate } from '../middleware/auth.js';
import {
  validateImageSignature,
  processImageWithSharp,
  storeImages,
} from '../utils/imageStorage.js';
import { UserUpload } from '../models/UserUpload.js';

export const uploadRouter = Router();

// Rate limiter for uploads: 30 requests per 15 minutes
const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Upload rate limit exceeded. Please try again after 15 minutes.' },
});

// Multer memory storage configuration (10 MB max)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB
    files: 1,
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!['.jpg', '.jpeg', '.png'].includes(ext)) {
      return cb(new Error('Only JPG and PNG images are allowed.'));
    }
    cb(null, true);
  },
});

// Wrap multer to format errors into clean JSON
function handleMulterUpload(req, res, next) {
  upload.single('image')(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'Image exceeds the maximum allowed size of 10 MB.' });
      }
      return res.status(400).json({ error: err.message });
    }
    if (err) {
      return res.status(400).json({ error: err.message });
    }
    next();
  });
}

// All upload routes require authentication
uploadRouter.use(authenticate);

// POST /api/uploads
uploadRouter.post('/', uploadLimiter, handleMulterUpload, async (req, res, next) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: 'No image file uploaded.' });
    }

    // Magic bytes signature verification
    const validation = await validateImageSignature(req.file.buffer);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.error });
    }

    // Process image: strip metadata, auto-rotate, resize
    const { mainBuffer, thumbBuffer } = await processImageWithSharp(req.file.buffer);

    // Store securely (Cloudinary or local authenticated storage)
    const stored = await storeImages({
      userId: req.user._id,
      originalName: req.file.originalname,
      mainBuffer,
      thumbBuffer,
      reqHost: req.get('host'),
      reqProtocol: req.protocol,
    });

    res.status(201).json({
      message: 'Image uploaded and processed successfully',
      imageUrl: stored.imageUrl,
      thumbUrl: stored.thumbUrl,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/uploads/:filename - Authenticated private image serving
uploadRouter.get('/:filename', async (req, res, next) => {
  try {
    const filename = path.basename(req.params.filename);

    // Security check: Verify that this image belongs to the requesting authenticated user
    const uploadRecord = await UserUpload.findOne({
      userId: req.user._id,
      $or: [{ filename }, { thumbFilename: filename }],
    });

    if (!uploadRecord) {
      return res.status(404).json({
        error: 'Image not found or you do not have permission to access it.',
      });
    }

    const filePath = path.resolve(process.cwd(), 'uploads', filename);

    try {
      await fs.access(filePath);
    } catch {
      return res.status(404).json({ error: 'Image file not found on disk.' });
    }

    const ext = path.extname(filename).toLowerCase();
    const contentType = ext === '.png' ? 'image/png' : 'image/jpeg';

    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(filePath);
  } catch (err) {
    next(err);
  }
});
