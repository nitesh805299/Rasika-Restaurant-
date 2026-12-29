const crypto = require('node:crypto');
const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const NODE_ENV = process.env.NODE_ENV || 'development';
const IS_PROD = NODE_ENV === 'production';
const PORT = Number.parseInt(process.env.PORT || '4000', 10);

function resolveSecret(envKey, minLen = 32) {
  const val = process.env[envKey];
  if (val && val.length >= minLen) return val;
  if (IS_PROD) throw new Error(`SECURITY ERROR: ${envKey} must be set (min ${minLen} chars) in production.`);
  return crypto.randomBytes(48).toString('hex');
}

const allowedOriginsRaw =
  process.env.ALLOWED_ORIGINS || `http://localhost:${PORT},http://127.0.0.1:${PORT}`;

module.exports = {
  NODE_ENV,
  IS_PROD,
  PORT,
  DATABASE_URL: process.env.DATABASE_URL || '',
  SQLITE_PATH: process.env.SQLITE_PATH || path.resolve(process.cwd(), 'data', 'rasika.sqlite'),
  JWT_SECRET: resolveSecret('JWT_SECRET', 32),
  QR_SIGNING_SECRET: process.env.QR_SIGNING_SECRET || 'rasika-dev-qr-hmac-secret-change-in-production-2026',
  ACCESS_TOKEN_TTL: '30m',
  ACCESS_COOKIE_MAX_AGE_MS: 30 * 60 * 1000,
  REFRESH_COOKIE_MAX_AGE_MS: 7 * 24 * 60 * 60 * 1000,
  ALLOWED_ORIGINS: allowedOriginsRaw.split(',').map((s) => s.trim()).filter(Boolean),
  // Editable Restaurant Identity
  RESTAURANT_NAME: process.env.RESTAURANT_NAME || 'Rasika',
  RESTAURANT_TAGLINE: process.env.RESTAURANT_TAGLINE || 'Pure Veg Kitchen, Delhi Chaat & Mithai',
  RESTAURANT_CITY: process.env.RESTAURANT_CITY || 'Connaught Place, New Delhi',
  RESTAURANT_PHONE: process.env.RESTAURANT_PHONE || '+91 11 4567 8900',
  RESTAURANT_GSTIN: process.env.RESTAURANT_GSTIN || '07AABCR1234F1Z5',
  RESTAURANT_UPI_ID: process.env.RESTAURANT_UPI_ID || '',
  GOOGLE_REVIEW_URL: process.env.GOOGLE_REVIEW_URL || 'https://search.google.com/local/writereview?placeid=ChIJ_DEMO_RASIKA_NEW_DELHI',
  // Razorpay (optional — Counter/COD & Test UPI work immediately without keys)
  RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID || '',
  RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET || '',
  RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET || '',
  ALLOW_DEMO_UPI: process.env.ALLOW_DEMO_UPI ? process.env.ALLOW_DEMO_UPI === 'true' : !IS_PROD,
  // n8n / WhatsApp Automation Webhook (optional)
  N8N_WEBHOOK_URL: process.env.N8N_WEBHOOK_URL || '',
  N8N_WEBHOOK_SECRET: process.env.N8N_WEBHOOK_SECRET || '',
  // Geofence for optional anti-fake-order location verification
  RESTAURANT_LAT: Number(process.env.RESTAURANT_LAT || 28.6315),
  RESTAURANT_LNG: Number(process.env.RESTAURANT_LNG || 77.2167),
  GEOFENCE_RADIUS_METERS: Number(process.env.GEOFENCE_RADIUS_METERS || 400),
  ENABLE_STRICT_GEOFENCE: process.env.ENABLE_STRICT_GEOFENCE === 'true',
  // Seeded staff credentials (change immediately in .env for live deployment!)
  ADMIN_EMAIL: process.env.ADMIN_EMAIL || 'owner@rasikakitchen.in',
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || 'RasikaOwner@2026!',
  KITCHEN_EMAIL: process.env.KITCHEN_EMAIL || 'kitchen@rasikakitchen.in',
  KITCHEN_PASSWORD: process.env.KITCHEN_PASSWORD || 'RasikaChef@2026!',
  MAX_FAILED_LOGINS: 5,
  LOCKOUT_MINUTES: 15,
};
