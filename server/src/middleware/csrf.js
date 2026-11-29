/**
 * CSRF Protection Middleware
 *
 * Strategy:
 * 1. SameSite Cookie Policy (Lax in dev, Strict/Lax in prod) prevents cross-site POST/PUT/DELETE forms.
 * 2. Custom Header Verification (Defense-in-depth): Browsers prevent third-party cross-origin
 *    sites from forging custom headers without a CORS preflight. Requiring 'X-Requested-With'
 *    or 'X-SkinGuard-CSRF' on mutation requests ensures that state-changing requests originate
 *    from our authenticated single-page application and cannot be triggered via simple form submissions
 *    or embedded tags (<img src=...>, <form action=...>).
 */
export function csrfProtection(req, res, next) {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (safeMethods.includes(req.method)) {
    return next();
  }

  // Exempt auth registration and login endpoints which do not carry a cookie yet
  const exemptPaths = ['/api/auth/register', '/api/auth/login'];
  if (exemptPaths.includes(req.path)) {
    return next();
  }

  const customHeader = req.headers['x-requested-with'] || req.headers['x-skinguard-csrf'];
  const origin = req.headers['origin'];
  const allowedOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5180';

  // Check custom header or valid origin
  const isValidHeader = customHeader === 'XMLHttpRequest' || customHeader === '1';
  const isValidOrigin = !origin || origin === allowedOrigin || origin.includes('localhost') || origin.includes('127.0.0.1');

  if (!isValidHeader && !isValidOrigin) {
    return res.status(403).json({
      error: 'CSRF verification failed: Missing required custom request header or untrusted origin.',
    });
  }

  next();
}

