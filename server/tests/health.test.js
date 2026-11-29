import request from 'supertest';
import dotenv from 'dotenv';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';

dotenv.config();

describe('GET /api/health', () => {
  let app;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    await connectDB();
    app = createApp();
  });

  afterAll(async () => {
    await disconnectDB();
  });

  it('should return 200 and healthy status when database is connected', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('status', 'healthy');
    expect(res.body).toHaveProperty('database', 'connected');
    expect(res.body).toHaveProperty('disclaimer');
  });
});

