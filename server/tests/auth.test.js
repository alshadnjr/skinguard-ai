import request from 'supertest';
import dotenv from 'dotenv';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { User } from '../src/models/User.js';

dotenv.config();

describe('Authentication & Consent API', () => {
  let app;
  const testUser = {
    name: 'Dr. Jane Doe',
    email: 'jane.doe@example.com',
    password: 'SecurePassword123!',
    consent: true,
  };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    await connectDB();
    app = createApp();
  });

  beforeEach(async () => {
    await User.deleteMany({ email: testUser.email });
  });

  afterAll(async () => {
    await User.deleteMany({ email: testUser.email });
    await disconnectDB();
  });

  it('should register a new user when consent is provided', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send(testUser);

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('user');
    expect(res.body.user.email).toBe(testUser.email.toLowerCase());
    expect(res.body.user).toHaveProperty('consentAcceptedAt');
    expect(res.headers['set-cookie']).toBeDefined();
    expect(res.headers['set-cookie'][0]).toContain('skinguard_token');
  });

  it('should reject registration without consent', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...testUser, consent: false });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
    expect(res.body.error).toContain('consent');
  });

  it('should reject registration with duplicate email', async () => {
    // First registration
    await request(app).post('/api/auth/register').send(testUser);

    // Second registration with same email
    const res = await request(app).post('/api/auth/register').send(testUser);
    expect(res.status).toBe(409);
    expect(res.body.error).toContain('already exists');
  });

  it('should log in an existing user with correct credentials', async () => {
    await request(app).post('/api/auth/register').send(testUser);

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: testUser.email, password: testUser.password });

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(testUser.email.toLowerCase());
    expect(res.headers['set-cookie']).toBeDefined();
  });

  it('should reject login with wrong password using generic error message', async () => {
    await request(app).post('/api/auth/register').send(testUser);

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: testUser.email, password: 'WrongPassword999!' });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid email or password.');
  });

  it('should return 401 on /api/auth/me without cookie', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error).toContain('Authentication required');
  });

  it('should return user info on /api/auth/me with valid cookie', async () => {
    const registerRes = await request(app)
      .post('/api/auth/register')
      .send(testUser);

    const cookie = registerRes.headers['set-cookie'];

    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', cookie);

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(testUser.email.toLowerCase());
  });
});
