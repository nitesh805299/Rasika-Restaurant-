const crypto = require('node:crypto');
const { QR_SIGNING_SECRET } = require('../config/env');

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };
const KEY_LEN = 64;

function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, KEY_LEN, SCRYPT_PARAMS, (err, key) => {
      if (err) return reject(err);
      resolve(`scrypt$${salt}$${key.toString('hex')}`);
    });
  });
}

function verifyPassword(password, stored) {
  return new Promise((resolve) => {
    if (typeof password !== 'string' || typeof stored !== 'string') return resolve(false);
    const parts = stored.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return resolve(false);
    const expected = Buffer.from(parts[2], 'hex');
    if (expected.length !== KEY_LEN) return resolve(false);
    crypto.scrypt(password, parts[1], KEY_LEN, SCRYPT_PARAMS, (err, derived) => {
      if (err) return resolve(false);
      resolve(crypto.timingSafeEqual(expected, derived));
    });
  });
}

function hashToken(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex');
}

function generateOpaqueToken(bytes = 48) {
  return crypto.randomBytes(bytes).toString('hex');
}

function safeEqual(a, b) {
  try {
    const ba = Buffer.from(String(a || ''), 'utf8');
    const bb = Buffer.from(String(b || ''), 'utf8');
    if (ba.length !== bb.length) return false;
    return crypto.timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}

function signTableCode(tableCode) {
  return crypto
    .createHmac('sha256', QR_SIGNING_SECRET)
    .update(`rasika-table:${String(tableCode).toUpperCase()}`)
    .digest('hex')
    .slice(0, 20);
}

function verifyTableSignature(tableCode, sig) {
  if (!tableCode || !sig) return false;
  return safeEqual(signTableCode(tableCode), sig);
}

function verifyRazorpaySignature({ orderId, paymentId, signature, secret }) {
  if (!orderId || !paymentId || !signature || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
  return safeEqual(expected, signature);
}

function haversineMeters(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function escapeLike(input) {
  return String(input || '').replace(/[\\%_]/g, '\\$&');
}

module.exports = {
  hashPassword,
  verifyPassword,
  hashToken,
  generateOpaqueToken,
  safeEqual,
  signTableCode,
  verifyTableSignature,
  verifyRazorpaySignature,
  haversineMeters,
  escapeLike,
};
