import request from 'supertest';
import mongoose from 'mongoose';
import sharp from 'sharp';
import fs from 'fs/promises';
import path from 'path';
import { jest } from '@jest/globals';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { WoundGroup } from '../src/models/WoundGroup.js';
import { WoundRecord } from '../src/models/WoundRecord.js';
import { UserUpload } from '../src/models/UserUpload.js';
import { mlService } from '../src/services/mlClient.js';

describe('Wound Monitoring API Integration Tests (Part D)', () => {
  let app;
  let userA, userB;
  let cookieA, cookieB;
  let sampleImageFilename;
  let sampleImageUrl;

  beforeAll(async () => {
    const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/skinguard_test';
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(mongoUri);
    }
    app = createApp();

    const uploadsDir = path.resolve(process.cwd(), 'uploads');
    await fs.mkdir(uploadsDir, { recursive: true });

    sampleImageFilename = `test_wound_${Date.now()}.jpg`;
    const svgCircle = `
      <svg width="200" height="200">
        <rect width="200" height="200" fill="#f0d5be"/>
        <circle cx="100" cy="100" r="40" fill="#dc2626"/>
      </svg>
    `;
    const imageBuffer = await sharp(Buffer.from(svgCircle)).jpeg().toBuffer();
    await fs.writeFile(path.join(uploadsDir, sampleImageFilename), imageBuffer);
  });

  afterAll(async () => {
    const uploadsDir = path.resolve(process.cwd(), 'uploads');
    try {
      await fs.unlink(path.join(uploadsDir, sampleImageFilename));
    } catch {}

    await User.deleteMany({ email: { $in: ['wound_a@test.com', 'wound_b@test.com'] } });
    if (userA) {
      await WoundGroup.deleteMany({ userId: userA.id });
      await WoundRecord.deleteMany({ userId: userA.id });
      await UserUpload.deleteMany({ userId: userA.id });
    }
    if (userB) {
      await WoundGroup.deleteMany({ userId: userB.id });
      await WoundRecord.deleteMany({ userId: userB.id });
      await UserUpload.deleteMany({ userId: userB.id });
    }
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    await WoundGroup.deleteMany({});
    await WoundRecord.deleteMany({});
    await User.deleteMany({ email: { $in: ['wound_a@test.com', 'wound_b@test.com'] } });
    await UserUpload.deleteMany({});

    // Register User A
    const resA = await request(app).post('/api/auth/register').send({
      name: 'Wound User A',
      email: 'wound_a@test.com',
      password: 'Password123!',
      consent: true,
    });
    userA = resA.body.user;
    cookieA = resA.headers['set-cookie'];

    // Register User B
    const resB = await request(app).post('/api/auth/register').send({
      name: 'Wound User B',
      email: 'wound_b@test.com',
      password: 'Password123!',
      consent: true,
    });
    userB = resB.body.user;
    cookieB = resB.headers['set-cookie'];

    // Ensure physical image is on disk and linked in UserUpload
    const filePath = path.resolve(process.cwd(), 'uploads', sampleImageFilename);
    const svgCircle = `
      <svg width="200" height="200">
        <rect width="200" height="200" fill="#f0d5be"/>
        <circle cx="100" cy="100" r="40" fill="#dc2626"/>
      </svg>
    `;
    const imageBuffer = await sharp(Buffer.from(svgCircle)).jpeg().toBuffer();
    await fs.writeFile(filePath, imageBuffer);

    await UserUpload.create({
      userId: userA.id,
      filename: sampleImageFilename,
      thumbFilename: '',
      originalName: 'wound.jpg',
      size: imageBuffer.length,
      storageType: 'local',
    });

    sampleImageUrl = `http://localhost:5050/api/uploads/${sampleImageFilename}`;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('1. POST & GET /api/wound-groups: creates and lists groups for owner', async () => {
    const res = await request(app)
      .post('/api/wound-groups')
      .set('Cookie', cookieA)
      .send({ name: 'Left Arm Incision', location: 'Left Forearm' });

    expect(res.status).toBe(201);
    expect(res.body._id).toBeDefined();
    expect(res.body.name).toBe('Left Arm Incision');

    const list = await request(app).get('/api/wound-groups').set('Cookie', cookieA);
    expect(list.status).toBe(200);
    expect(list.body.woundGroups).toHaveLength(1);
    expect(list.body.woundGroups[0].name).toBe('Left Arm Incision');
  });

  test('2. Trend Insufficient: 0 or 1 record returns insufficient trend', async () => {
    const groupRes = await request(app)
      .post('/api/wound-groups')
      .set('Cookie', cookieA)
      .send({ name: 'Surgical site' });
    const groupId = groupRes.body._id;

    // 0 records
    const trend0 = await request(app).get(`/api/wound-groups/${groupId}/trend`).set('Cookie', cookieA);
    expect(trend0.status).toBe(200);
    expect(trend0.body.trend).toBe('insufficient');
    expect(trend0.body.recordsCount).toBe(0);

    // Add 1 record
    await WoundRecord.create({
      userId: userA.id,
      woundGroupId: groupId,
      imageUrl: sampleImageUrl,
      date: '2026-11-01',
      stage: 'Haemostasis',
      areaCm2: 10,
      autoAreaPct: 15,
      measurementBasis: 'measured cm²',
    });

    const trend1 = await request(app).get(`/api/wound-groups/${groupId}/trend`).set('Cookie', cookieA);
    expect(trend1.status).toBe(200);
    expect(trend1.body.trend).toBe('insufficient');
    expect(trend1.body.recordsCount).toBe(1);
  });

  test('3. Trend Decreasing (healing): >= 10% reduction returns decreasing', async () => {
    const group = await WoundGroup.create({ userId: userA.id, name: 'Healing abrasion' });

    // Day 1: 20 cm2
    await WoundRecord.create({
      userId: userA.id,
      woundGroupId: String(group._id),
      imageUrl: sampleImageUrl,
      date: '2026-11-01',
      stage: 'Inflammation',
      areaCm2: 20,
      autoAreaPct: 25,
      measurementBasis: 'measured cm²',
    });

    // Day 7: 12 cm2 (-40%)
    await WoundRecord.create({
      userId: userA.id,
      woundGroupId: String(group._id),
      imageUrl: sampleImageUrl,
      date: '2026-11-07',
      stage: 'Proliferation',
      areaCm2: 12,
      autoAreaPct: 15,
      measurementBasis: 'measured cm²',
    });

    const res = await request(app).get(`/api/wound-groups/${group._id}/trend`).set('Cookie', cookieA);
    expect(res.status).toBe(200);
    expect(res.body.trend).toBe('decreasing');
    expect(res.body.percentChange).toBe(-40);
    expect(res.body.measurementBasis).toBe('measured cm²');
    expect(res.body.latestStage).toBe('Proliferation');
    expect(res.body.clinicalReviewRecommended).toBe(false);
  });

  test('4. Trend Increasing (warning): >= +10% growth returns increasing & recommends review', async () => {
    const group = await WoundGroup.create({ userId: userA.id, name: 'Expanding lesion' });

    // Day 1: 10 cm2
    await WoundRecord.create({
      userId: userA.id,
      woundGroupId: String(group._id),
      imageUrl: sampleImageUrl,
      date: '2026-11-01',
      stage: 'Inflammation',
      areaCm2: 10,
      autoAreaPct: 12,
      measurementBasis: 'measured cm²',
    });

    // Day 5: 15 cm2 (+50%)
    await WoundRecord.create({
      userId: userA.id,
      woundGroupId: String(group._id),
      imageUrl: sampleImageUrl,
      date: '2026-11-05',
      stage: 'Inflammation',
      areaCm2: 15,
      autoAreaPct: 18,
      measurementBasis: 'measured cm²',
    });

    const res = await request(app).get(`/api/wound-groups/${group._id}/trend`).set('Cookie', cookieA);
    expect(res.status).toBe(200);
    expect(res.body.trend).toBe('increasing');
    expect(res.body.percentChange).toBe(50);
    expect(res.body.clinicalReviewRecommended).toBe(true);
    expect(res.body.message).toContain('Clinical review advised');
  });

  test('5. Trend Stable: change between -9% and +9%', async () => {
    const group = await WoundGroup.create({ userId: userA.id, name: 'Stable incision' });

    await WoundRecord.create({
      userId: userA.id,
      woundGroupId: String(group._id),
      imageUrl: sampleImageUrl,
      date: '2026-11-01',
      stage: 'Proliferation',
      areaCm2: 10.0,
      autoAreaPct: 10,
      measurementBasis: 'measured cm²',
    });

    await WoundRecord.create({
      userId: userA.id,
      woundGroupId: String(group._id),
      imageUrl: sampleImageUrl,
      date: '2026-11-04',
      stage: 'Proliferation',
      areaCm2: 9.5, // -5%
      autoAreaPct: 9.5,
      measurementBasis: 'measured cm²',
    });

    const res = await request(app).get(`/api/wound-groups/${group._id}/trend`).set('Cookie', cookieA);
    expect(res.status).toBe(200);
    expect(res.body.trend).toBe('stable');
    expect(res.body.percentChange).toBe(-5);
  });

  test('6. Warning-sign override: critical signs trigger clinical review even if decreasing', async () => {
    const group = await WoundGroup.create({ userId: userA.id, name: 'Ulcer with signs' });

    await WoundRecord.create({
      userId: userA.id,
      woundGroupId: String(group._id),
      imageUrl: sampleImageUrl,
      date: '2026-11-01',
      stage: 'Inflammation',
      areaCm2: 20,
      signs: ['Persistent redness'],
      measurementBasis: 'measured cm²',
    });

    await WoundRecord.create({
      userId: userA.id,
      woundGroupId: String(group._id),
      imageUrl: sampleImageUrl,
      date: '2026-11-08',
      stage: 'Inflammation',
      areaCm2: 14, // -30% (decreasing)
      signs: ['Reopening after healing'], // CRITICAL SIGN
      measurementBasis: 'measured cm²',
    });

    const res = await request(app).get(`/api/wound-groups/${group._id}/trend`).set('Cookie', cookieA);
    expect(res.status).toBe(200);
    expect(res.body.trend).toBe('decreasing');
    expect(res.body.clinicalReviewRecommended).toBe(true);
    expect(res.body.warningSigns).toContain('Reopening after healing');
    expect(res.body.message).toContain('Critical warning signs are present');
  });

  test('7. Mixed measurements: falls back to autoAreaPct relative estimate when areaCm2 is missing', async () => {
    const group = await WoundGroup.create({ userId: userA.id, name: 'Mixed measurements' });

    // Day 1 has areaCm2
    await WoundRecord.create({
      userId: userA.id,
      woundGroupId: String(group._id),
      imageUrl: sampleImageUrl,
      date: '2026-11-01',
      stage: 'Inflammation',
      areaCm2: 10,
      autoAreaPct: 20, // 20%
    });

    // Day 2 has autoAreaPct only (no areaCm2)
    await WoundRecord.create({
      userId: userA.id,
      woundGroupId: String(group._id),
      imageUrl: sampleImageUrl,
      date: '2026-11-05',
      stage: 'Proliferation',
      areaCm2: null,
      autoAreaPct: 14, // 14% -> -30% relative
    });

    const res = await request(app).get(`/api/wound-groups/${group._id}/trend`).set('Cookie', cookieA);
    expect(res.status).toBe(200);
    expect(res.body.measurementBasis).toBe('relative estimate');
    expect(res.body.trend).toBe('decreasing');
    expect(res.body.percentChange).toBe(-30);
  });

  test('8. Ownership isolation: User B cannot access or delete User A wound group or records', async () => {
    const group = await WoundGroup.create({ userId: userA.id, name: 'Private group A' });

    // User B tries to view trend -> 404
    const trendB = await request(app).get(`/api/wound-groups/${group._id}/trend`).set('Cookie', cookieB);
    expect(trendB.status).toBe(404);

    // User B tries to delete group -> 404
    const delB = await request(app).delete(`/api/wound-groups/${group._id}`).set('Cookie', cookieB);
    expect(delB.status).toBe(404);

    // User A can delete their own group -> 200
    const delA = await request(app).delete(`/api/wound-groups/${group._id}`).set('Cookie', cookieA);
    expect(delA.status).toBe(200);
  });

  test('9. Validation: rejects future dates (400) and duplicate uploads on same date (409)', async () => {
    const group = await WoundGroup.create({ userId: userA.id, name: 'Validation group' });

    // Future date
    const futureRes = await request(app)
      .post('/api/wounds')
      .set('Cookie', cookieA)
      .send({
        woundGroupId: String(group._id),
        imageUrl: sampleImageUrl,
        date: '2099-01-01',
        stage: 'Haemostasis',
      });
    expect(futureRes.status).toBe(400);
    expect(futureRes.body.error).toContain('future');

    // Mock ML segmentation
    jest.spyOn(mlService, 'segmentWound').mockResolvedValue({
      success: true,
      area_pixels: 5000,
      area_pct_of_image: 12.5,
      area_cm2: 12.5,
      mask_overlay_base64: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
    });

    // Valid upload today
    const validRes = await request(app)
      .post('/api/wounds')
      .set('Cookie', cookieA)
      .send({
        woundGroupId: String(group._id),
        imageUrl: sampleImageUrl,
        date: '2026-11-10',
        stage: 'Haemostasis',
      });
    expect(validRes.status).toBe(201);
    expect(validRes.body.maskOverlayUrl).toContain('/api/uploads/wound_mask_');

    // Duplicate upload on same date with same image
    const dupRes = await request(app)
      .post('/api/wounds')
      .set('Cookie', cookieA)
      .send({
        woundGroupId: String(group._id),
        imageUrl: sampleImageUrl,
        date: '2026-11-10',
        stage: 'Haemostasis',
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error).toContain('already exists');
  });

  test('10. ML segmentation failure: persists record gracefully even if ML returns failure', async () => {
    const group = await WoundGroup.create({ userId: userA.id, name: 'Fail ML group' });

    jest.spyOn(mlService, 'segmentWound').mockResolvedValue({
      success: false,
      area_pixels: 0,
      area_pct_of_image: 0,
      area_cm2: null,
      mask_overlay_base64: null,
      confidence_note: 'Could not segment',
    });

    const res = await request(app)
      .post('/api/wounds')
      .set('Cookie', cookieA)
      .send({
        woundGroupId: String(group._id),
        imageUrl: sampleImageUrl,
        date: '2026-11-12',
        stage: 'Haemostasis',
        areaCm2: 8, // manual area provided
      });

    expect(res.status).toBe(201);
    expect(res.body.areaCm2).toBe(8);
    expect(res.body.measurementBasis).toBe('measured cm²');
    expect(res.body.autoAreaPct).toBe(0);
    expect(res.body.maskOverlayUrl).toBe('');
  });
});
