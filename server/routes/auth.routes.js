const express = require('express');
const { z } = require('zod');
const { db } = require('../db');
const { MAX_FAILED_LOGINS, LOCKOUT_MINUTES } = require('../config/env');
const { verifyPassword, hashToken } = require('../utils/security');
const { logAudit } = require('../utils/audit');
const { validate } = require('../middleware/validate');
const { authLimiter } = require('../middleware/rateLimit');
const { REFRESH_COOKIE, issueSession, clearSession, requireAuth } = require('../middleware/auth');

const router = express.Router();

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email.').max(150).transform((v) => v.toLowerCase()),
  password: z.string().min(1, 'Password is required.').max(128),
});

router.post('/login', authLimiter, validate(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = await db.get(
      'SELECT id, name, email, password_hash, role, failed_login_attempts, locked_until FROM users WHERE email = ?',
      [email]
    );
    if (!user) {
      await logAudit({ req, action: 'LOGIN_FAILED_UNKNOWN', entity: 'auth', metadata: { email } });
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
      return res.status(423).json({ error: `Account locked due to failed attempts. Retry in ${LOCKOUT_MINUTES} min.` });
    }
    const ok = await verifyPassword(password, user.password_hash);
    if (!ok) {
      const attempts = Number(user.failed_login_attempts || 0) + 1;
      const locked = attempts >= MAX_FAILED_LOGINS ? new Date(Date.now() + LOCKOUT_MINUTES * 60000).toISOString() : null;
      await db.run('UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?', [attempts, locked, user.id]);
      await logAudit({ req, user, action: locked ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED', entity: 'user', entityId: user.id });
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    await db.run('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?', [user.id]);
    const safeUser = { id: user.id, name: user.name, email: user.email, role: user.role };
    await issueSession(res, safeUser);
    await logAudit({ req, user: safeUser, action: 'LOGIN_SUCCESS', entity: 'user', entityId: safeUser.id });
    return res.json({ user: safeUser });
  } catch (err) {
    return next(err);
  }
});

router.post('/refresh', authLimiter, async (req, res, next) => {
  try {
    const raw = req.cookies?.[REFRESH_COOKIE];
    if (!raw) return res.status(401).json({ error: 'No session.' });
    const stored = await db.get('SELECT id, user_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = ?', [hashToken(raw)]);
    if (!stored || stored.revoked_at || new Date(stored.expires_at).getTime() <= Date.now()) {
      await clearSession(req, res);
      return res.status(401).json({ error: 'Session expired.' });
    }
    const user = await db.get('SELECT id, name, email, role FROM users WHERE id = ?', [stored.user_id]);
    if (!user) return res.status(401).json({ error: 'Account missing.' });
    await db.run("UPDATE refresh_tokens SET revoked_at = datetime('now') WHERE id = ?", [stored.id]);
    await issueSession(res, user);
    return res.json({ user });
  } catch (err) {
    return next(err);
  }
});

router.post('/logout', async (req, res, next) => {
  try {
    await clearSession(req, res);
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));

module.exports = router;
