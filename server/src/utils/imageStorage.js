import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import sharp from 'sharp';
import { v2 as cloudinary } from 'cloudinary';
import { fileTypeFromBuffer } from 'file-type';
import { UserUpload } from '../models/UserUpload.js';

// Configure Cloudinary if credentials are present
const isCloudinaryConfigured = Boolean(
  process.env.CLOUDINARY_CLOUD_NAME &&
  process.env.CLOUDINARY_API_KEY &&
  process.env.CLOUDINARY_API_SECRET
);

if (isCloudinaryConfigured) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

/**
 * Validates that a buffer is genuinely a JPG or PNG by checking MIME and magic bytes.
 */
export async function validateImageSignature(buffer) {
  if (!buffer || buffer.length < 8) {
    return { valid: false, error: 'File is empty or corrupted.' };
  }

  // Fast magic bytes check
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;

  if (!isJpeg && !isPng) {
    return {
      valid: false,
      error: 'Invalid file signature. File is not an authentic JPEG or PNG image.',
    };
  }

  // Detailed file-type library verification
  try {
    const detected = await fileTypeFromBuffer(buffer);
    if (!detected || !['image/jpeg', 'image/png'].includes(detected.mime)) {
      return {
        valid: false,
        error: 'Unsupported image format detected. Only genuine JPG and PNG files are accepted.',
      };
    }
  } catch {
    // If file-type library fails, fast check already succeeded
  }

  return { valid: true };
}

/**
 * Strips EXIF/GPS metadata, auto-rotates, and produces:
 * 1) 1024px max dimension JPEG
 * 2) 256px max dimension JPEG thumbnail
 */
export async function processImageWithSharp(buffer) {
  try {
    // auto-rotate and strip metadata
    const baseSharp = sharp(buffer, { failOn: 'none' }).rotate();

    const [mainBuffer, thumbBuffer] = await Promise.all([
      baseSharp
        .clone()
        .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 85, mozjpeg: true })
        .toBuffer(),
      baseSharp
        .clone()
        .resize(256, 256, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 80, mozjpeg: true })
        .toBuffer(),
    ]);

    return { mainBuffer, thumbBuffer };
  } catch {
    const err = new Error('The uploaded image file is corrupted or unreadable. Please choose a valid JPG or PNG.');
    err.status = 400;
    throw err;
  }
}

/**
 * Uploads processed buffers to Cloudinary or falls back to local authenticated storage.
 */
export async function storeImages({ userId, originalName, mainBuffer, thumbBuffer, reqHost: _reqHost, reqProtocol: _reqProtocol }) {
  const randomPrefix = crypto.randomBytes(16).toString('hex');
  const mainFilename = `img_${randomPrefix}.jpg`;
  const thumbFilename = `thumb_${randomPrefix}.jpg`;

  if (isCloudinaryConfigured) {
    // Cloudinary Storage (private per user)
    const uploadToCloudinary = (buf, filename) => {
      return new Promise((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
          {
            folder: `skinguard/user_${userId}`,
            public_id: filename.replace('.jpg', ''),
            resource_type: 'image',
            format: 'jpg',
          },
          (err, result) => {
            if (err) reject(err);
            else resolve(result.secure_url);
          }
        );
        uploadStream.end(buf);
      });
    };

    const [imageUrl, thumbUrl] = await Promise.all([
      uploadToCloudinary(mainBuffer, mainFilename),
      uploadToCloudinary(thumbBuffer, thumbFilename),
    ]);

    await UserUpload.create({
      userId,
      filename: mainFilename,
      thumbFilename,
      originalName,
      size: mainBuffer.length,
      storageType: 'cloudinary',
    });

    return { imageUrl, thumbUrl };
  }

  // Local storage fallback
  const uploadsDir = path.resolve(process.cwd(), 'uploads');
  await fs.mkdir(uploadsDir, { recursive: true });

  const mainPath = path.join(uploadsDir, mainFilename);
  const thumbPath = path.join(uploadsDir, thumbFilename);

  await Promise.all([
    fs.writeFile(mainPath, mainBuffer),
    fs.writeFile(thumbPath, thumbBuffer),
  ]);

  await UserUpload.create({
    userId,
    filename: mainFilename,
    thumbFilename,
    originalName,
    size: mainBuffer.length,
    storageType: 'local',
  });

  return {
    imageUrl: `/api/uploads/${mainFilename}`,
    thumbUrl: `/api/uploads/${thumbFilename}`,
  };
}

/**
 * Retrieves a stored image buffer for a specific user after verifying ownership.
 */
export async function getStoredImageBuffer(userId, imageIdentifier) {
  if (!imageIdentifier) {
    throw new Error('Image identifier or URL is required.');
  }

  // Extract filename whether provided as a full URL or direct filename
  const filename = path.basename(imageIdentifier);

  const uploadRecord = await UserUpload.findOne({
    userId,
    $or: [{ filename }, { thumbFilename: filename }],
  });

  if (!uploadRecord) {
    const err = new Error('Image not found or access denied.');
    err.status = 404;
    throw err;
  }

  if (uploadRecord.storageType === 'cloudinary') {
    // For Cloudinary, fetch remote asset
    const res = await fetch(imageIdentifier);
    if (!res.ok) {
      const err = new Error('Failed to retrieve image from cloud storage.');
      err.status = 502;
      throw err;
    }
    const arrayBuffer = await res.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      filename,
      uploadRecord,
    };
  }

  // Local filesystem storage
  const filePath = path.resolve(process.cwd(), 'uploads', filename);
  try {
    const buffer = await fs.readFile(filePath);
    return {
      buffer,
      filename,
      uploadRecord,
    };
  } catch {
    const err = new Error('Image file not found on server disk.');
    err.status = 404;
    throw err;
  }
}

/**
 * Saves a generated base64 image (such as Grad-CAM or wound mask) as a private file on disk.
 */
export async function storePrivateOverlay({ userId, base64Data, prefix = 'overlay', reqHost: _reqHost, reqProtocol: _reqProtocol }) {
  if (!base64Data) return null;

  // Strip prefix like data:image/jpeg;base64,
  const cleanBase64 = base64Data.replace(/^data:image\/\w+;base64,/, '');
  const buffer = Buffer.from(cleanBase64, 'base64');

  const randomPrefix = crypto.randomBytes(16).toString('hex');
  const filename = `${prefix}_${randomPrefix}.jpg`;

  const uploadsDir = path.resolve(process.cwd(), 'uploads');
  await fs.mkdir(uploadsDir, { recursive: true });
  const filePath = path.join(uploadsDir, filename);

  await fs.writeFile(filePath, buffer);

  await UserUpload.create({
    userId,
    filename,
    thumbFilename: '',
    originalName: `${prefix}.jpg`,
    size: buffer.length,
    storageType: 'local',
  });

  return `/api/uploads/${filename}`;
}

/**
 * Safely deletes a stored image and its UserUpload record if owned by userId.
 */
export async function deleteStoredImageByUrl(userId, imageIdentifier) {
  if (!imageIdentifier) return;
  const filename = path.basename(imageIdentifier);

  const uploadRecord = await UserUpload.findOne({
    userId,
    $or: [{ filename }, { thumbFilename: filename }],
  });

  if (!uploadRecord) return;

  if (uploadRecord.storageType === 'local') {
    const mainPath = path.resolve(process.cwd(), 'uploads', uploadRecord.filename);
    try {
      await fs.unlink(mainPath);
    } catch {}

    if (uploadRecord.thumbFilename) {
      const thumbPath = path.resolve(process.cwd(), 'uploads', uploadRecord.thumbFilename);
      try {
        await fs.unlink(thumbPath);
      } catch {}
    }
  }

  await UserUpload.deleteOne({ _id: uploadRecord._id });
}


