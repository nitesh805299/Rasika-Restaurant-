const { ALLOWED_ORIGINS } = require('../config/env');

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

function csrfOriginGuard(req, res, next) {
  if (SAFE.has(req.method)) return next();
  const origin = req.headers.origin;
  const referer = req.headers.referer;
  if (!origin && !referer) return next();
  try {
    const u = new URL(origin || referer);
    const sameHost = req.get('host') && u.host === req.get('host');
    if (sameHost || ALLOWED_ORIGINS.includes(`${u.protocol}//${u.host}`)) return next();
  } catch {
    return res.status(403).json({ error: 'CSRF check failed.' });
  }
  return res.status(403).json({ error: 'Cross-site request blocked.' });
}

module.exports = { csrfOriginGuard };
