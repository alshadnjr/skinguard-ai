import request from 'supertest';
import sharp from 'sharp';
import dotenv from 'dotenv';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { UserUpload } from '../src/models/UserUpload.js';

dotenv.config();

describe('POST /api/uploads Pipeline', () => {
  let app;
  let authCookie;
  let otherAuthCookie;
  let testUserId;
  let otherUserId;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    await connectDB();
    app = createApp();

    await User.deleteMany({ email: { $in: ['uploader@example.com', 'other@example.com'] } });

    // Create main user
    const regRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Uploader User',
        email: 'uploader@example.com',
        password: 'Password123!',
        consent: true,
      });
    authCookie = regRes.headers['set-cookie'];
    testUserId = regRes.body.user.id;

    // Create second user to test private isolation
    const otherRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Other User',
        email: 'other@example.com',
        password: 'Password123!',
        consent: true,
      });
    otherAuthCookie = otherRes.headers['set-cookie'];
    otherUserId = otherRes.body.user.id;
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $in: ['uploader@example.com', 'other@example.com'] } });
    await UserUpload.deleteMany({ userId: { $in: [testUserId, otherUserId] } });
    await disconnectDB();
  });

  it('should reject unauthenticated upload requests with 401', async () => {
    const validPng = await sharp({
      create: { width: 50, height: 50, channels: 3, background: { r: 255, g: 0, b: 0 } },
    })
      .png()
      .toBuffer();

    const res = await request(app)
      .post('/api/uploads')
      .attach('image', validPng, 'test.png');

    expect(res.status).toBe(401);
  });

  it('should accept and process a valid JPG image, returning imageUrl and thumbUrl', async () => {
    const validJpg = await sharp({
      create: { width: 400, height: 300, channels: 3, background: { r: 13, g: 148, b: 136 } },
    })
      .jpeg()
      .toBuffer();

    const res = await request(app)
      .post('/api/uploads')
      .set('Cookie', authCookie)
      .attach('image', validJpg, 'lesion.jpg');

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('imageUrl');
    expect(res.body).toHaveProperty('thumbUrl');
    expect(res.body.imageUrl).toContain('/api/uploads/');
  });

  it('should reject wrong file type (.pdf or .txt) with clear error', async () => {
    const textBuffer = Buffer.from('Just plain text content');

    const res = await request(app)
      .post('/api/uploads')
      .set('Cookie', authCookie)
      .attach('image', textBuffer, 'notes.txt');

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('Only JPG and PNG images are allowed');
  });

  it('should reject a fake file renamed to .jpg (checking magic bytes)', async () => {
    const fakeJpgBuffer = Buffer.from('This is a text file maliciously renamed to .jpg');

    const res = await request(app)
      .post('/api/uploads')
      .set('Cookie', authCookie)
      .attach('image', fakeJpgBuffer, 'malicious.jpg');

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('not an authentic JPEG or PNG image');
  });

  it('should reject an oversized file (>10MB)', async () => {
    // 10.5 MB buffer
    const oversizedBuffer = Buffer.alloc(10.5 * 1024 * 1024);

    const res = await request(app)
      .post('/api/uploads')
      .set('Cookie', authCookie)
      .attach('image', oversizedBuffer, 'giant.jpg');

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('maximum allowed size of 10 MB');
  });

  it('should prevent User B from accessing an image uploaded by User A', async () => {
    const validJpg = await sharp({
      create: { width: 100, height: 100, channels: 3, background: { r: 0, g: 255, b: 0 } },
    })
      .jpeg()
      .toBuffer();

    // User A uploads
    const uploadRes = await request(app)
      .post('/api/uploads')
      .set('Cookie', authCookie)
      .attach('image', validJpg, 'private.jpg');

    const imageUrl = uploadRes.body.imageUrl;
    const filename = imageUrl.split('/').pop();

    // User A can access
    const userAAccess = await request(app)
      .get(`/api/uploads/${filename}`)
      .set('Cookie', authCookie);
    expect(userAAccess.status).toBe(200);

    // User B is forbidden / not found
    const userBAccess = await request(app)
      .get(`/api/uploads/${filename}`)
      .set('Cookie', otherAuthCookie);
    expect(userBAccess.status).toBe(404);
  });
});

