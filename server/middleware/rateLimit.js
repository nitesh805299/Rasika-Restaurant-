const { rateLimit } = require('express-rate-limit');
const isTest = process.env.NODE_ENV === 'test';

function safeIp(req) {
  const raw = String(req.ip || req.socket?.remoteAddress || 'unknown');
  return raw.startsWith('::ffff:') ? raw.slice(7) : raw;
}

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 2000 : 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again shortly.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 200 : 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please wait 15 minutes.' },
});

// Best-practice Restaurant Wi-Fi safe limiter:
// - Dine-In QR: scoped per (IP + TableCode) so 20 tables sharing ONE Wi-Fi router NEVER block each other!
// - Takeaway / Delivery: scoped per IP (30 / 5 min) to stop automated spam.
const orderLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  keyGenerator: (req) => {
    const ip = safeIp(req);
    const tc = req.body && typeof req.body.tableCode === 'string' ? req.body.tableCode.trim().toUpperCase().slice(0, 10) : '';
    const isDineIn = req.body && req.body.orderType === 'dine_in' && tc;
    return isDineIn ? `dine:${ip}:${tc}` : `online:${ip}`;
  },
  max: (req) => {
    if (isTest) return 200;
    const isDineIn = req.body && req.body.orderType === 'dine_in' && req.body.tableCode;
    return isDineIn ? 12 : 30;
  },
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many orders from this table right now. Please wait a couple of minutes.' },
});

module.exports = { apiLimiter, authLimiter, orderLimiter };
