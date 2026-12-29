const jwt = require('jsonwebtoken');
const {
  IS_PROD,
  JWT_SECRET,
  ACCESS_TOKEN_TTL,
  ACCESS_COOKIE_MAX_AGE_MS,
  REFRESH_COOKIE_MAX_AGE_MS,
} = require('../config/env');
const { db } = require('../db');
const { generateOpaqueToken, hashToken } = require('../utils/security');
const { logAudit } = require('../utils/audit');

const ACCESS_COOKIE = 'rk_access';
const REFRESH_COOKIE = 'rk_refresh';

function cookieOpts(maxAge) {
  return { httpOnly: true, secure: IS_PROD, sameSite: 'lax', path: '/', maxAge };
}

async function issueSession(res, user) {
  const token = jwt.sign({ sub: String(user.id), role: user.role, email: user.email, name: user.name }, JWT_SECRET, {
    expiresIn: ACCESS_TOKEN_TTL,
    algorithm: 'HS256',
  });
  const rawRefresh = generateOpaqueToken(48);
  await db.run('INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)', [
    user.id,
    hashToken(rawRefresh),
    new Date(Date.now() + REFRESH_COOKIE_MAX_AGE_MS).toISOString(),
  ]);
  res.cookie(ACCESS_COOKIE, token, cookieOpts(ACCESS_COOKIE_MAX_AGE_MS));
  res.cookie(REFRESH_COOKIE, rawRefresh, { ...cookieOpts(REFRESH_COOKIE_MAX_AGE_MS), path: '/api/auth' });
}

async function clearSession(req, res) {
  const raw = req.cookies?.[REFRESH_COOKIE];
  if (raw) {
    await db.run("UPDATE refresh_tokens SET revoked_at = datetime('now') WHERE token_hash = ? AND revoked_at IS NULL", [
      hashToken(raw),
    ]);
  }
  res.clearCookie(ACCESS_COOKIE, { path: '/' });
  res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
}

function decodeAccess(req) {
  const tok = req.cookies?.[ACCESS_COOKIE] || (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7).trim() : null);
  if (!tok) return null;
  try {
    const p = jwt.verify(tok, JWT_SECRET, { algorithms: ['HS256'] });
    return { id: Number(p.sub), role: p.role, email: p.email, name: p.name };
  } catch {
    return null;
  }
}

function requireRole(allowedRoles) {
  return async (req, res, next) => {
    const decoded = decodeAccess(req);
    if (!decoded) return res.status(401).json({ error: 'Authentication required. Please sign in at /staff-login.' });
    const fresh = await db.get('SELECT id, name, email, role FROM users WHERE id = ?', [decoded.id]);
    if (!fresh || !allowedRoles.includes(fresh.role)) {
      await logAudit({ req, user: decoded, action: 'UNAUTHORIZED_ACCESS', entity: 'route', entityId: req.originalUrl });
      return res.status(403).json({ error: 'Forbidden: insufficient permissions.' });
    }
    req.user = fresh;
    next();
  };
}

const requireAdmin = requireRole(['admin']);
const requireKitchenOrAdmin = requireRole(['kitchen', 'admin']);
const requireAuth = requireRole(['customer', 'kitchen', 'admin']);

module.exports = {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  issueSession,
  clearSession,
  decodeAccess,
  requireAuth,
  requireAdmin,
  requireKitchenOrAdmin,
};
