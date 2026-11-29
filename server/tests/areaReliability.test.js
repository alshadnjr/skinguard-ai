import request from 'supertest';
import mongoose from 'mongoose';
import sharp from 'sharp';
import fs from 'fs/promises';
import path from 'path';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { WoundGroup } from '../src/models/WoundGroup.js';
import { WoundRecord } from '../src/models/WoundRecord.js';
import { UserUpload } from '../src/models/UserUpload.js';
import { calculateABCDE, computeAreaReliabilityScore } from '../src/services/abcde.js';

describe('Step 11F: Area Reliability Score & Honest Measurements', () => {
  let app;
  let authCookie;
  let testUser;
  let woundGroup;
  let testImageFilename;

  beforeAll(async () => {
    const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/skinguard';
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(mongoUri);
    }
    app = createApp();

    await User.deleteMany({ email: 'test_reliability@skinguard.test' });
    const regRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Reliability Tester',
        email: 'test_reliability@skinguard.test',
        password: 'Password123!',
        consent: true,
      });
    testUser = regRes.body.user;
    authCookie = regRes.headers['set-cookie'];
    const userId = testUser.id || testUser._id;

    woundGroup = await WoundGroup.create({
      userId,
      name: 'Test Leg Incision',
      location: 'Leg',
    });

    const uploadsDir = path.resolve(process.cwd(), 'uploads');
    await fs.mkdir(uploadsDir, { recursive: true });

    testImageFilename = `test_wound_rel_${Date.now()}.jpg`;
    const imageBuffer = await sharp({
      create: {
        width: 200,
        height: 200,
        channels: 3,
        background: { r: 240, g: 213, b: 190 },
      },
    }).jpeg().toBuffer();

    await fs.writeFile(path.join(uploadsDir, testImageFilename), imageBuffer);
    await UserUpload.create({
      userId,
      filename: testImageFilename,
      originalName: 'test.jpg',
      mimeType: 'image/jpeg',
      size: imageBuffer.length,
    });
  });

  afterAll(async () => {
    const uploadsDir = path.resolve(process.cwd(), 'uploads');
    try {
      await fs.unlink(path.join(uploadsDir, testImageFilename));
    } catch {}

    if (testUser) {
      await WoundRecord.deleteMany({ userId: testUser._id });
      await WoundGroup.deleteMany({ userId: testUser._id });
      await UserUpload.deleteMany({ userId: testUser._id });
      await User.deleteMany({ _id: testUser._id });
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });

  it('1. Clear pigmented lesion achieves HIGH reliability with approximate area numbers', async () => {
    // Generate 256x256 image with clear skin and a dark pigmented mole
    const w = 256, h = 256;
    const buf = Buffer.alloc(w * h * 3);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 3;
        const dx = x - 128, dy = y - 128;
        if (dx * dx + dy * dy < 32 * 32) {
          buf[idx] = 50;
          buf[idx + 1] = 25;
          buf[idx + 2] = 20;
        } else {
          buf[idx] = 220;
          buf[idx + 1] = 185;
          buf[idx + 2] = 170;
        }
      }
    }

    const jpeg = await sharp(buf, { raw: { width: w, height: h, channels: 3 } }).jpeg().toBuffer();
    const result = await calculateABCDE(jpeg);

    expect(result.gateStatus).toBe('LESION_PRESENT');
    expect(result.affectedArea).not.toBeNull();
    expect(result.affectedArea.reliabilityScore).toBe('HIGH');
    expect(result.affectedArea.isReliable).toBe(true);
    expect(typeof result.affectedArea.photoPct).toBe('number');
    expect(result.affectedArea.photoPct).toBeGreaterThan(3.0);
    expect(result.affectedArea.approximatePhotoPct).toMatch(/^~\d/);
    expect(result.affectedArea.warning).toBeNull();
  });

  it('2. Low-contrast image evaluates to LOW reliability and suppresses area numbers', async () => {
    const w = 256, h = 256;
    const buf = Buffer.alloc(w * h * 3);
    const mask = new Uint8Array(w * h);
    let n = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 3;
        const dx = x - 128, dy = y - 128;
        if (dx * dx + dy * dy < 25 * 25) {
          buf[idx] = 205;
          buf[idx + 1] = 180;
          buf[idx + 2] = 168;
          mask[y * w + x] = 1;
          n++;
        } else {
          buf[idx] = 210;
          buf[idx + 1] = 182;
          buf[idx + 2] = 170;
        }
      }
    }

    const score = computeAreaReliabilityScore({
      data: buf,
      w,
      h,
      mask,
      n,
      fovCount: w * h,
      vignetteMask: new Uint8Array(w * h),
      borderTouchRatio: 0,
    });

    expect(score.reliabilityScore).toBe('LOW');
    expect(score.isReliable).toBe(false);
    expect(score.unreliableReasons.some((r) => r.includes('Low lesion-to-skin color contrast'))).toBe(true);
    expect(score.warning).toBe('Outline may be inaccurate – check it yourself, or enter the size manually.');
  });

  it('3. Tiny micro-lesion evaluates to LOW reliability', async () => {
    const w = 256, h = 256;
    const buf = Buffer.alloc(w * h * 3);
    const mask = new Uint8Array(w * h);
    let n = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 3;
        const dx = x - 128, dy = y - 128;
        if (dx * dx + dy * dy < 3 * 3) {
          buf[idx] = 30; buf[idx + 1] = 20; buf[idx + 2] = 15;
          mask[y * w + x] = 1;
          n++;
        } else {
          buf[idx] = 220; buf[idx + 1] = 185; buf[idx + 2] = 170;
        }
      }
    }

    const score = computeAreaReliabilityScore({
      data: buf,
      w,
      h,
      mask,
      n,
      fovCount: w * h,
      vignetteMask: new Uint8Array(w * h),
      borderTouchRatio: 0,
    });

    expect(score.reliabilityScore).toBe('LOW');
    expect(score.isReliable).toBe(false);
    expect(score.unreliableReasons.some((r) => r.includes('too small for stable area measurement'))).toBe(true);
  });

  it('4. Wound entry with manual area uses manual cm² as ground truth even if automated is LOW', async () => {
    const res = await request(app)
      .post('/api/wounds')
      .set('Cookie', authCookie)
      .send({
        woundGroupId: String(woundGroup._id),
        imageUrl: `/api/uploads/${testImageFilename}`,
        date: '2026-11-16',
        stage: 'Granulation',
        areaCm2: 4.8, // Manual measurement
        signs: [],
        notes: 'Clinical ruler verified 4.8 cm2',
      });

    expect(res.status).toBe(201);
    expect(res.body.areaCm2).toBe(4.8);
    expect(res.body.measurementBasis).toBe('measured cm²');
    expect(res.body.reliabilityScore).toBe('HIGH');
  });
});
