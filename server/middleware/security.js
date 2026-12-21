import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';

export const CUSTOM_CSRF_HEADER = 'x-requested-with';
export const CUSTOM_CSRF_VALUE = 'Vellum-MD';

export function createHelmetMiddleware() {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        mediaSrc: ["'none'"],
        frameSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"]
      }
    },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'no-referrer' },
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin' },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    hsts: false,
    xPoweredBy: false
  });
}

export function permissionsPolicyMiddleware(_req, res, next) {
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()'
  );
  res.setHeader('Cache-Control', 'no-store');
  next();
}

export function createApiRateLimiters() {
  const readLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 300,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many requests, please slow down.' }
  });

  const writeLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 90,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many write operations, please try again shortly.' }
  });

  return { readLimiter, writeLimiter };
}

export function createOriginAndCsrfGuard(config) {
  const mutatingMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

  return function originAndCsrfGuard(req, res, next) {
    const origin = req.headers.origin;
    const host = req.headers.host;

    if (origin) {
      const sameOriginHttp = host ? `http://${host}` : null;
      const sameOriginHttps = host ? `https://${host}` : null;
      const allowed =
        origin === sameOriginHttp ||
        origin === sameOriginHttps ||
        (!config.isProd && config.allowedDevOrigins.has(origin));

      if (!allowed) {
        return res.status(403).json({ error: 'Origin not allowed.' });
      }
    }

    const fetchSite = req.headers['sec-fetch-site'];
    if (fetchSite && fetchSite === 'cross-site') {
      return res.status(403).json({ error: 'Cross-site requests are blocked.' });
    }

    if (mutatingMethods.has(req.method)) {
      const headerVal = req.headers[CUSTOM_CSRF_HEADER];
      if (headerVal !== CUSTOM_CSRF_VALUE) {
        return res.status(403).json({ error: 'Missing or invalid security header.' });
      }
    }

    return next();
  };
}

export function apiErrorHandler(err, _req, res, _next) {
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Document exceeds the 2 MB maximum size limit.' });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request payload.' });
  }
  if (err && typeof err.status === 'number' && err.isOperational) {
    return res.status(err.status).json({ error: err.message, code: err.code || 'REQUEST_ERROR' });
  }
  // Never expose internal filesystem paths or stack traces to clients
  return res.status(500).json({ error: 'An unexpected server error occurred.' });
}
