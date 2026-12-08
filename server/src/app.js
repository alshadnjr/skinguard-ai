import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import mongoSanitize from 'express-mongo-sanitize';
import mongoose from 'mongoose';
import path from 'path';
import fs from 'fs/promises';
import { validateEnvironment } from './config/security.js';
import { errorHandler } from './middleware/errorHandler.js';
import { csrfProtection } from './middleware/csrf.js';
import { authRouter } from './routes/authRoutes.js';
import { meRouter } from './routes/meRoutes.js';
import { analysisRouter } from './routes/analysisRoutes.js';
import { woundRouter } from './routes/woundRoutes.js';
import { woundGroupRouter } from './routes/woundGroupRoutes.js';
import { uploadRouter } from './routes/uploadRoutes.js';

export function createApp() {
  validateEnvironment();
  const app = express();

  // Security Headers
  app.use(helmet());

  // CORS - allow client origin only
  const clientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5180';
  app.use(
    cors({
      origin: clientOrigin,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-SkinGuard-CSRF'],
    })
  );

  // Request Logging
  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }

  // Cookie parsing for secure JWT cookies
  app.use(cookieParser());

  // Body Parsing with strict limits
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Sanitize incoming body and query from MongoDB operator injection ($gt, $ne)
  app.use(mongoSanitize());

  // CSRF Defense-in-Depth for mutation requests
  app.use(csrfProtection);

  // General Rate Limiter (600 requests per minute, skipping static image GETs and session checks)
  const generalLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 600,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) =>
      req.method === 'GET' &&
      (req.path.startsWith('/uploads/') || req.path === '/auth/session' || req.path === '/health'),
    message: { error: 'Too many requests, please try again later.' },
  });
  app.use('/api', generalLimiter);

  // Specific Rate Limiter for ML Analyses (30 requests per 15 minutes)
  const analysisLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Analysis rate limit reached. Please wait a few minutes before submitting new photos.' },
  });

  // Health check endpoint
  app.get('/api/health', (req, res) => {
    const dbState = mongoose.connection.readyState;
    const dbStatus =
      dbState === 1
        ? 'connected'
        : dbState === 2
        ? 'connecting'
        : 'disconnected';

    const isHealthy = dbState === 1;

    res.status(isHealthy ? 200 : 503).json({
      status: isHealthy ? 'healthy' : 'degraded',
      database: dbStatus,
      service: 'SkinGuard AI API',
      timestamp: new Date().toISOString(),
      disclaimer: 'Academic screening prototype. Not for clinical diagnosis.',
    });
  });

  // Model info endpoint for About page
  app.get('/api/model-info', async (req, res) => {
    try {
      const reportPath = path.resolve(process.cwd(), '../ml-service/models/metrics_report.json');
      const data = await fs.readFile(reportPath, 'utf8');
      const parsed = JSON.parse(data);
      res.json(parsed);
    } catch {
      res.json({
        model_architecture: 'MobileNetV2 (Transfer Learning)',
        smoke_test_run: true,
        warning: 'Demo model – not yet fully trained',
        classes: ['akiec', 'bcc', 'bkl', 'df', 'mel', 'nv', 'vasc'],
      });
    }
  });

  // API Routes
  app.use('/api/auth', authRouter);
  app.use('/api/me', meRouter);
  app.use('/api/analyses', analysisLimiter, analysisRouter);
  app.use('/api/wound-groups', woundGroupRouter);
  app.use('/api/wounds', woundRouter);
  app.use('/api/uploads', uploadRouter);

  // Central Error Handler
  app.use(errorHandler);

  return app;
}
