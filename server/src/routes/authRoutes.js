import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { User } from '../models/User.js';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';

export const authRouter = Router();

// Rate limiter for auth endpoints: 20 attempts per 15 minutes
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again after 15 minutes.' },
});

// Zod Validation Schemas
const registerSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100, 'Name is too long'),
  email: z.string().trim().email('Invalid email address').toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters long'),
  consent: z.literal(true, {
    errorMap: () => ({
      message: 'You must provide consent acknowledging that images are uploaded to and stored on the server for automated analysis.',
    }),
  }),
});

const loginSchema = z.object({
  email: z.string().trim().email('Invalid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

function generateToken(userId) {
  const secret = process.env.JWT_SECRET || 'skinguard_default_secret_key_change_me';
  return jwt.sign({ id: userId }, secret, { expiresIn: '7d' });
}

function setAuthCookie(res, token) {
  const isProduction = process.env.NODE_ENV === 'production';
  res.cookie('skinguard_token', token, {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'strict' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    path: '/',
  });
}

// POST /api/auth/register
authRouter.post(
  '/register',
  authLimiter,
  validate(registerSchema),
  async (req, res, next) => {
    try {
      const { name, email, password, consent: _consent } = req.body;

      // Check duplicate
      const existingUser = await User.findOne({ email });
      if (existingUser) {
        return res.status(409).json({
          error: 'An account with this email address already exists.',
        });
      }

      // Hash password
      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash(password, salt);

      const user = await User.create({
        name,
        email,
        passwordHash,
        consentAcceptedAt: new Date(),
      });

      const token = generateToken(user._id);
      setAuthCookie(res, token);

      res.status(201).json({
        message: 'Account created successfully',
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          consentAcceptedAt: user.consentAcceptedAt,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/auth/login
authRouter.post(
  '/login',
  authLimiter,
  validate(loginSchema),
  async (req, res, next) => {
    try {
      const { email, password } = req.body;

      const user = await User.findOne({ email });
      if (!user) {
        return res.status(401).json({
          error: 'Invalid email or password.',
        });
      }

      const isMatch = await bcrypt.compare(password, user.passwordHash);
      if (!isMatch) {
        return res.status(401).json({
          error: 'Invalid email or password.',
        });
      }

      const token = generateToken(user._id);
      setAuthCookie(res, token);

      res.json({
        message: 'Logged in successfully',
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          consentAcceptedAt: user.consentAcceptedAt,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/auth/logout
authRouter.post('/logout', (req, res) => {
  res.clearCookie('skinguard_token', {
    httpOnly: true,
    sameSite: process.env.NODE_ENV === 'production' ? 'strict' : 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  });
  res.json({ message: 'Logged out successfully' });
});

// GET /api/auth/session - non-erroring session check for frontend initialization
authRouter.get('/session', async (req, res) => {
  try {
    const token = req.cookies?.skinguard_token;
    if (!token) {
      return res.json({ authenticated: false, user: null });
    }
    const secret = process.env.JWT_SECRET || 'skinguard_default_secret_key_change_me';
    const decoded = jwt.verify(token, secret);
    const user = await User.findById(decoded.id).select('-passwordHash').lean();
    if (!user) {
      return res.json({ authenticated: false, user: null });
    }
    return res.json({
      authenticated: true,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        consentAcceptedAt: user.consentAcceptedAt,
      },
    });
  } catch {
    return res.json({ authenticated: false, user: null });
  }
});

// GET /api/auth/me
authRouter.get('/me', authenticate, (req, res) => {
  res.json({
    user: {
      id: req.user._id,
      name: req.user.name,
      email: req.user.email,
      consentAcceptedAt: req.user.consentAcceptedAt,
    },
  });
});

