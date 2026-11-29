import request from 'supertest';
import mongoose from 'mongoose';
import sharp from 'sharp';
import fs from 'fs/promises';
import path from 'path';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Analysis } from '../src/models/Analysis.js';
import { WoundGroup } from '../src/models/WoundGroup.js';
import { WoundRecord } from '../src/models/WoundRecord.js';
import { UserUpload } from '../src/models/UserUpload.js';
import { validateEnvironment } from '../src/config/security.js';

describe('Security & Privacy Hardening Tests (Step 9)', () => {
  let app;
  let uploadsDir;

  beforeAll(async () => {
    const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/skinguard_test';
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(mongoUri);
    }
    app = createApp();
    uploadsDir = path.resolve(process.cwd(), 'uploads');
    await fs.mkdir(uploadsDir, { recursive: true });
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  describe('Environment Validation (Production Boot Refusal)', () => {
    const originalEnv = process.env;

    beforeEach(() => {
      process.env = { ...originalEnv };
    });

    afterEach(() => {
      process.env = originalEnv;
    });

    it('should throw an error in production if JWT_SECRET is missing', () => {
      process.env.NODE_ENV = 'production';
      delete process.env.JWT_SECRET;
      process.env.ML_API_KEY = 'valid_production_ml_api_key_32_characters_long_123';

      expect(() => validateEnvironment()).toThrow(/Server startup refused in production/);
    });

    it('should throw an error in production if JWT_SECRET is a known placeholder', () => {
      process.env.NODE_ENV = 'production';
      process.env.JWT_SECRET = 'super_secret_skinguard_jwt_token_key_32chars_minimum';
      process.env.ML_API_KEY = 'valid_production_ml_api_key_32_characters_long_123';

      expect(() => validateEnvironment()).toThrow(/cannot be a default placeholder/);
    });

    it('should throw an error in production if JWT_SECRET is under 32 characters', () => {
      process.env.NODE_ENV = 'production';
      process.env.JWT_SECRET = 'short_secret';
      process.env.ML_API_KEY = 'valid_production_ml_api_key_32_characters_long_123';

      expect(() => validateEnvironment()).toThrow(/at least 32 characters/);
    });

    it('should throw an error in production if ML_API_KEY is missing or placeholder', () => {
      process.env.NODE_ENV = 'production';
      process.env.JWT_SECRET = 'a_secure_custom_production_jwt_key_that_is_long_enough';
      process.env.ML_API_KEY = 'skinguard_shared_ml_secret_key_change_in_production';

      expect(() => validateEnvironment()).toThrow(/ML_API_KEY/);
    });

    it('should succeed when valid non-placeholder secrets >= 32 chars are provided', () => {
      process.env.NODE_ENV = 'production';
      process.env.JWT_SECRET = 'a_secure_custom_production_jwt_key_that_is_long_enough';
      process.env.ML_API_KEY = 'another_custom_production_ml_key_that_is_32_chars';

      expect(() => validateEnvironment()).not.toThrow();
    });
  });

  describe('CSRF Defense-in-Depth', () => {
    let authCookie;

    beforeAll(async () => {
      await User.deleteMany({ email: 'csrf_test@example.com' });
      const regRes = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'CSRF Test User',
          email: 'csrf_test@example.com',
          password: 'Password123!',
          consent: true,
        });
      authCookie = regRes.headers['set-cookie'];
    });

    afterAll(async () => {
      await User.deleteMany({ email: 'csrf_test@example.com' });
    });

    it('should reject state-changing requests from foreign origins without custom header', async () => {
      const res = await request(app)
        .delete('/api/me')
        .set('Cookie', authCookie)
        .set('Origin', 'http://malicious-website.com');

      expect(res.status).toBe(403);
      expect(res.body.error).toContain('CSRF');
    });

    it('should allow state-changing requests with custom X-Requested-With header', async () => {
      const res = await request(app)
        .get('/api/me/export')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('user');
    });
  });

  describe('NoSQL Injection Sanitization', () => {
    it('should strip $gt / $ne operators in request bodies via express-mongo-sanitize', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({
          email: { $gt: '' },
          password: 'somepassword',
        });

      // express-mongo-sanitize strips keys starting with $
      // resulting in email being undefined or non-string, failing zod validation
      expect(res.status).toBe(400);
    });
  });

  describe('Account Cascade Deletion & Data Export (GDPR / Right to be Forgotten)', () => {
    let user;
    let authCookie;
    let testImageFilename;

    beforeEach(async () => {
      await User.deleteMany({ email: 'privacy_user@example.com' });

      // Create test user
      const regRes = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Privacy Patient',
          email: 'privacy_user@example.com',
          password: 'SecurePassword123!',
          consent: true,
        });

      user = regRes.body.user;
      authCookie = regRes.headers['set-cookie'];

      // Create synthetic image file
      testImageFilename = `privacy_test_${Date.now()}.jpg`;
      const svg = '<svg width="100" height="100"><circle cx="50" cy="50" r="30" fill="#a0522d"/></svg>';
      const imgBuffer = await sharp(Buffer.from(svg)).jpeg().toBuffer();
      await fs.writeFile(path.join(uploadsDir, testImageFilename), imgBuffer);

      const imageUrl = `/api/uploads/${testImageFilename}`;

      // Create UserUpload record
      await UserUpload.create({
        userId: user.id,
        filename: testImageFilename,
        originalName: 'lesion.jpg',
        mimetype: 'image/jpeg',
        size: imgBuffer.length,
        url: imageUrl,
      });

      // Create Analysis record
      await Analysis.create({
        userId: user.id,
        imageUrl,
        thumbUrl: imageUrl,
        diameterMm: 8,
        recentChange: false,
        modelResult: {
          label: 'nv',
          confidence: 0.88,
          probabilities: { nv: 0.88 },
          uncertainty: 0.12,
        },
        abcdeFeatures: [],
        risk: 'LOW',
        summary: 'Benign nevocellular nevus pattern.',
      });

      // Create WoundGroup and WoundRecord
      const group = await WoundGroup.create({
        userId: user.id,
        name: 'Left arm scratch',
        location: 'Left Forearm',
      });

      await WoundRecord.create({
        userId: user.id,
        woundGroupId: group._id,
        imageUrl,
        date: new Date(),
        areaCm2: 3.5,
        stage: 'PROLIFERATIVE',
        signs: ['ERYTHEMA'],
        notes: 'Healing normally',
      });
    });

    afterEach(async () => {
      try {
        await fs.unlink(path.join(uploadsDir, testImageFilename));
      } catch {}
      await User.deleteMany({ email: 'privacy_user@example.com' });
    });

    it('should export all user data in a structured JSON payload', async () => {
      const res = await request(app)
        .get('/api/me/export')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('exportedAt');
      expect(res.body.user.email).toBe('privacy_user@example.com');
      expect(res.body.analyses).toHaveLength(1);
      expect(res.body.woundGroups).toHaveLength(1);
      expect(res.body.woundRecords).toHaveLength(1);
      expect(res.body.uploads).toHaveLength(1);
    });

    it('should cascade-delete all database records and physically unlink files on DELETE /api/me', async () => {
      // Verify file exists before deletion
      const filePath = path.join(uploadsDir, testImageFilename);
      const existsBefore = await fs.access(filePath).then(() => true).catch(() => false);
      expect(existsBefore).toBe(true);

      const res = await request(app)
        .delete('/api/me')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest');

      expect(res.status).toBe(200);
      expect(res.body.message).toContain('Your account and all associated clinical records');
      expect(res.body.deleted.analyses).toBe(1);
      expect(res.body.deleted.woundGroups).toBe(1);
      expect(res.body.deleted.woundRecords).toBe(1);

      // Verify file was unlinked from disk
      const existsAfter = await fs.access(filePath).then(() => true).catch(() => false);
      expect(existsAfter).toBe(false);

      // Verify all DB collections no longer contain user records
      const userCount = await User.countDocuments({ _id: user.id });
      const analysisCount = await Analysis.countDocuments({ userId: user.id });
      const groupCount = await WoundGroup.countDocuments({ userId: user.id });
      const recordCount = await WoundRecord.countDocuments({ userId: user.id });
      const uploadCount = await UserUpload.countDocuments({ userId: user.id });

      expect(userCount).toBe(0);
      expect(analysisCount).toBe(0);
      expect(groupCount).toBe(0);
      expect(recordCount).toBe(0);
      expect(uploadCount).toBe(0);

      // Verify auth cookie was cleared
      const setCookie = res.headers['set-cookie'];
      expect(setCookie).toBeDefined();
      expect(setCookie[0]).toContain('skinguard_token=;');
    });
  });
});
