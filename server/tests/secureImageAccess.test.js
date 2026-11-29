import request from 'supertest';
import sharp from 'sharp';
import dotenv from 'dotenv';
import path from 'path';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { UserUpload } from '../src/models/UserUpload.js';
import { storePrivateOverlay } from '../src/utils/imageStorage.js';

dotenv.config();

describe('Secure Image Serving & Ownership Isolation (Step 12)', () => {
  let app;
  let ownerCookie;
  let intruderCookie;
  let ownerUserId;
  let intruderUserId;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    await connectDB();
    app = createApp();

    await User.deleteMany({ email: { $in: ['img_owner@example.com', 'img_intruder@example.com'] } });

    // Register legitimate image owner
    const regOwner = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Image Owner',
        email: 'img_owner@example.com',
        password: 'Password123!',
        consent: true,
      });
    ownerCookie = regOwner.headers['set-cookie'];
    ownerUserId = regOwner.body.user.id;

    // Register unauthorized user
    const regIntruder = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Image Intruder',
        email: 'img_intruder@example.com',
        password: 'Password123!',
        consent: true,
      });
    intruderCookie = regIntruder.headers['set-cookie'];
    intruderUserId = regIntruder.body.user.id;
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $in: ['img_owner@example.com', 'img_intruder@example.com'] } });
    await UserUpload.deleteMany({ userId: { $in: [ownerUserId, intruderUserId] } });
    await disconnectDB();
  });

  it('should upload an image and return relative URLs (/api/uploads/...)', async () => {
    const testJpg = await sharp({
      create: { width: 120, height: 120, channels: 3, background: { r: 100, g: 150, b: 200 } },
    })
      .jpeg()
      .toBuffer();

    const uploadRes = await request(app)
      .post('/api/uploads')
      .set('Cookie', ownerCookie)
      .attach('image', testJpg, 'sample_lesion.jpg');

    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.imageUrl).toMatch(/^\/api\/uploads\/img_[a-f0-9]+\.jpg$/);
    expect(uploadRes.body.thumbUrl).toMatch(/^\/api\/uploads\/thumb_[a-f0-9]+\.jpg$/);
  });

  it('should return 200 with image Content-Type, CORP, and private Cache-Control for owner', async () => {
    const testJpg = await sharp({
      create: { width: 80, height: 80, channels: 3, background: { r: 50, g: 100, b: 150 } },
    })
      .jpeg()
      .toBuffer();

    const uploadRes = await request(app)
      .post('/api/uploads')
      .set('Cookie', ownerCookie)
      .attach('image', testJpg, 'authorized_test.jpg');

    const imageUrl = uploadRes.body.imageUrl;
    const filename = path.basename(imageUrl);

    const res = await request(app)
      .get(`/api/uploads/${filename}`)
      .set('Cookie', ownerCookie);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/(jpeg|jpg)/);
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(res.headers['cache-control']).toContain('private');
    expect(res.body.length).toBeGreaterThan(0);
  });

  it('should reject unauthenticated image requests with 401', async () => {
    const testJpg = await sharp({
      create: { width: 60, height: 60, channels: 3, background: { r: 200, g: 50, b: 50 } },
    })
      .jpeg()
      .toBuffer();

    const uploadRes = await request(app)
      .post('/api/uploads')
      .set('Cookie', ownerCookie)
      .attach('image', testJpg, 'unauth_test.jpg');

    const filename = path.basename(uploadRes.body.imageUrl);

    const res = await request(app).get(`/api/uploads/${filename}`);

    expect(res.status).toBe(401);
    expect(res.body.error).toContain('Authentication required');
  });

  it('should return 404 when another authenticated user requests the image', async () => {
    const testJpg = await sharp({
      create: { width: 60, height: 60, channels: 3, background: { r: 10, g: 200, b: 50 } },
    })
      .jpeg()
      .toBuffer();

    const uploadRes = await request(app)
      .post('/api/uploads')
      .set('Cookie', ownerCookie)
      .attach('image', testJpg, 'private_owner.jpg');

    const filename = path.basename(uploadRes.body.imageUrl);

    const res = await request(app)
      .get(`/api/uploads/${filename}`)
      .set('Cookie', intruderCookie);

    expect(res.status).toBe(404);
    expect(res.body.error).toContain('Image not found or you do not have permission');
  });

  it('should serve private overlays (e.g. Grad-CAM) securely to owner and block intruder', async () => {
    const overlayJpg = await sharp({
      create: { width: 50, height: 50, channels: 3, background: { r: 255, g: 255, b: 0 } },
    })
      .jpeg()
      .toBuffer();

    const base64Data = `data:image/jpeg;base64,${overlayJpg.toString('base64')}`;
    const overlayUrl = await storePrivateOverlay({
      userId: ownerUserId,
      base64Data,
      prefix: 'gradcam',
    });

    expect(overlayUrl).toMatch(/^\/api\/uploads\/gradcam_[a-f0-9]+\.jpg$/);
    const filename = path.basename(overlayUrl);

    // Owner access
    const ownerRes = await request(app)
      .get(`/api/uploads/${filename}`)
      .set('Cookie', ownerCookie);

    expect(ownerRes.status).toBe(200);
    expect(ownerRes.headers['content-type']).toMatch(/image\/(jpeg|jpg)/);

    // Intruder access
    const intruderRes = await request(app)
      .get(`/api/uploads/${filename}`)
      .set('Cookie', intruderCookie);

    expect(intruderRes.status).toBe(404);
  });
});
