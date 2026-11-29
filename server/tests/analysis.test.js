import request from 'supertest';
import mongoose from 'mongoose';
import sharp from 'sharp';
import fs from 'fs/promises';
import path from 'path';
import { jest } from '@jest/globals';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Analysis } from '../src/models/Analysis.js';
import { UserUpload } from '../src/models/UserUpload.js';
import { mlService } from '../src/services/mlClient.js';

describe('Analysis API Integration Tests (Part B)', () => {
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

    // Create synthetic test image file in uploads/
    const uploadsDir = path.resolve(process.cwd(), 'uploads');
    await fs.mkdir(uploadsDir, { recursive: true });

    sampleImageFilename = `test_lesion_${Date.now()}.jpg`;
    const svgCircle = `
      <svg width="200" height="200">
        <rect width="200" height="200" fill="#f0d5be"/>
        <circle cx="100" cy="100" r="40" fill="#3c2014"/>
      </svg>
    `;
    const imageBuffer = await sharp(Buffer.from(svgCircle)).jpeg().toBuffer();
    await fs.writeFile(path.join(uploadsDir, sampleImageFilename), imageBuffer);
  });

  afterAll(async () => {
    // Clean up created files and test data
    const uploadsDir = path.resolve(process.cwd(), 'uploads');
    try {
      await fs.unlink(path.join(uploadsDir, sampleImageFilename));
    } catch {}

    await User.deleteMany({ email: { $in: ['analysis_a@test.com', 'analysis_b@test.com'] } });
    if (userA) await Analysis.deleteMany({ userId: userA._id });
    if (userB) await Analysis.deleteMany({ userId: userB._id });
    if (userA) await UserUpload.deleteMany({ userId: userA._id });
    if (userB) await UserUpload.deleteMany({ userId: userB._id });

    await mongoose.connection.close();
  });

  beforeEach(async () => {
    await Analysis.deleteMany({});
    await User.deleteMany({ email: { $in: ['analysis_a@test.com', 'analysis_b@test.com'] } });
    await UserUpload.deleteMany({});

    // Register User A
    const resA = await request(app).post('/api/auth/register').send({
      name: 'User A',
      email: 'analysis_a@test.com',
      password: 'Password123!',
      consent: true,
    });
    userA = resA.body.user;
    cookieA = resA.headers['set-cookie'];

    // Register User B
    const resB = await request(app).post('/api/auth/register').send({
      name: 'User B',
      email: 'analysis_b@test.com',
      password: 'Password123!',
      consent: true,
    });
    userB = resB.body.user;
    cookieB = resB.headers['set-cookie'];

    // Associate the test image with User A in UserUpload
    await UserUpload.create({
      userId: userA.id,
      filename: sampleImageFilename,
      thumbFilename: '',
      originalName: 'test.jpg',
      size: 1024,
      storageType: 'local',
    });

    sampleImageUrl = `http://localhost:5050/api/uploads/${sampleImageFilename}`;

    // Ensure physical image file is present on disk for this test
    const filePath = path.resolve(process.cwd(), 'uploads', sampleImageFilename);
    const svgCircle = `
      <svg width="200" height="200">
        <rect width="200" height="200" fill="#f0d5be"/>
        <circle cx="100" cy="100" r="40" fill="#3c2014"/>
      </svg>
    `;
    const imageBuffer = await sharp(Buffer.from(svgCircle)).jpeg().toBuffer();
    await fs.writeFile(filePath, imageBuffer);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('1. Validation: rejects invalid payload missing imageUrl', async () => {
    const res = await request(app)
      .post('/api/analyses')
      .set('Cookie', cookieA)
      .send({ diameterMm: 5 });

    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
  });

  test('2. Success: processes image, calls ML service, runs ABCDE and saves analysis', async () => {
    jest.spyOn(mlService, 'predictLesion').mockResolvedValue({
      label: 'nv',
      display_name: 'Melanocytic nevi',
      confidence: 0.88,
      uncertainty: 0.12,
      probabilities: { nv: 0.88, mel: 0.05, bkl: 0.07 },
      model_version: 'v1.0.0-mobilenetv2',
      gradcam_image_base64: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      fairness_notice: 'Fairness notice text',
    });

    const res = await request(app)
      .post('/api/analyses')
      .set('Cookie', cookieA)
      .send({
        imageUrl: sampleImageUrl,
        diameterMm: 4,
        recentChange: false,
      });

    expect(res.status).toBe(201);
    expect(res.body._id).toBeDefined();
    expect(res.body.userId).toBe(userA.id);
    expect(res.body.modelResult.label).toBe('nv');
    expect(res.body.modelResult.confidence).toBe(0.88);
    expect(res.body.risk).toBeDefined();
    expect(res.body.abcdeFeatures).toHaveLength(6);
    expect(res.body.gradcamUrl).toContain('/api/uploads/gradcam_');
    expect(res.body.nextAction).toBeDefined();
  });

  test('3. ML Down: returns 503 Service Unavailable when ML client throws 503', async () => {
    const mlError = new Error('ML service unavailable');
    mlError.status = 503;
    jest.spyOn(mlService, 'predictLesion').mockRejectedValue(mlError);

    const res = await request(app)
      .post('/api/analyses')
      .set('Cookie', cookieA)
      .send({
        imageUrl: sampleImageUrl,
      });

    expect(res.status).toBe(503);
    expect(res.body.error).toContain('unavailable');
  });

  test('4. Inconclusive result: maps properly to ABCDE flag count', async () => {
    jest.spyOn(mlService, 'predictLesion').mockResolvedValue({
      label: 'inconclusive',
      display_name: 'Inconclusive – see a dermatologist',
      confidence: 0.35,
      uncertainty: 0.89,
      probabilities: { nv: 0.35, mel: 0.3, bkl: 0.35 },
      model_version: 'v1.0.0-mobilenetv2',
      gradcam_image_base64: null,
      fairness_notice: 'Fairness notice',
    });

    const res = await request(app)
      .post('/api/analyses')
      .set('Cookie', cookieA)
      .send({
        imageUrl: sampleImageUrl,
        diameterMm: 8, // flags diameter
        recentChange: true, // flags evolution
      });

    expect(res.status).toBe(201);
    expect(res.body.modelResult.label).toBe('inconclusive');
    expect(['MODERATE', 'HIGH']).toContain(res.body.risk);
    expect(res.body.summary).toContain('Screening model was inconclusive');
  });

  test('5. Ownership isolation: User B cannot see or delete User A records (returns 404)', async () => {
    jest.spyOn(mlService, 'predictLesion').mockResolvedValue({
      label: 'bkl',
      display_name: 'Benign keratosis',
      confidence: 0.75,
      uncertainty: 0.25,
      probabilities: { bkl: 0.75 },
    });

    // Create analysis as User A
    const created = await request(app)
      .post('/api/analyses')
      .set('Cookie', cookieA)
      .send({ imageUrl: sampleImageUrl });

    const analysisId = created.body._id;

    // User A lists: 1 item
    const listA = await request(app).get('/api/analyses').set('Cookie', cookieA);
    expect(listA.status).toBe(200);
    expect(listA.body.analyses).toHaveLength(1);

    // User B lists: 0 items
    const listB = await request(app).get('/api/analyses').set('Cookie', cookieB);
    expect(listB.status).toBe(200);
    expect(listB.body.analyses).toHaveLength(0);

    // User B tries to get User A's record -> 404 (not 403)
    const getB = await request(app).get(`/api/analyses/${analysisId}`).set('Cookie', cookieB);
    expect(getB.status).toBe(404);

    // User B tries to delete User A's record -> 404 (not 403)
    const delB = await request(app).delete(`/api/analyses/${analysisId}`).set('Cookie', cookieB);
    expect(delB.status).toBe(404);

    // User A deletes their own record -> 200
    const delA = await request(app).delete(`/api/analyses/${analysisId}`).set('Cookie', cookieA);
    expect(delA.status).toBe(200);
  });

  test('6. GET /api/analyses/compare returns both records for owner', async () => {
    jest.spyOn(mlService, 'predictLesion').mockResolvedValue({
      label: 'nv',
      confidence: 0.9,
      uncertainty: 0.1,
      probabilities: {},
    });

    const res1 = await request(app)
      .post('/api/analyses')
      .set('Cookie', cookieA)
      .send({ imageUrl: sampleImageUrl, diameterMm: 3 });

    const res2 = await request(app)
      .post('/api/analyses')
      .set('Cookie', cookieA)
      .send({ imageUrl: sampleImageUrl, diameterMm: 5 });

    const id1 = res1.body._id;
    const id2 = res2.body._id;

    const comp = await request(app)
      .get(`/api/analyses/compare?a=${id1}&b=${id2}`)
      .set('Cookie', cookieA);

    expect(comp.status).toBe(200);
    expect(comp.body.a._id).toBe(id1);
    expect(comp.body.b._id).toBe(id2);
  });

  test('7. Real integration test against live ML service (skipped if service is down)', async () => {
    const health = await mlService.checkMLHealth();
    if (!health.healthy) {
      console.log('[-] Live ML service not reachable. Skipping live integration test.');
      return;
    }

    const res = await request(app)
      .post('/api/analyses')
      .set('Cookie', cookieA)
      .send({
        imageUrl: sampleImageUrl,
        diameterMm: 5,
        recentChange: false,
      });

    expect(res.status).toBe(201);
    expect(res.body.modelResult).toBeDefined();
    expect(res.body.modelResult.label).toBeDefined();
    expect(res.body.modelResult.uncertainty).toBeDefined();
  });
});
