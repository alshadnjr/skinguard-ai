import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';

export async function authenticate(req, res, next) {
  try {
    const token =
      req.cookies?.skinguard_token ||
      (req.headers.authorization?.startsWith('Bearer ')
        ? req.headers.authorization.split(' ')[1]
        : null);

    if (!token) {
      return res.status(401).json({
        error: 'Authentication required. Please log in.',
      });
    }

    const secret = process.env.JWT_SECRET || 'skinguard_default_secret_key_change_me';
    const decoded = jwt.verify(token, secret);

    const user = await User.findById(decoded.id).select('-passwordHash');
    if (!user) {
      return res.status(401).json({
        error: 'User session is invalid. Please log in again.',
      });
    }

    req.user = user;
    next();
  } catch {
    return res.status(401).json({
      error: 'Invalid or expired session token. Please log in again.',
    });
  }
}

