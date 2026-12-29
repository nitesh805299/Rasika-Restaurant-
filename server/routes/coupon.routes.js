const express = require('express');
const { z } = require('zod');
const { db, dbBool } = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { logAudit } = require('../utils/audit');

const router = express.Router();

function computeDiscount(coupon, taxableAmount) {
  if (!coupon || !coupon.is_active) return { valid: false, error: 'Coupon is inactive or not found.' };
  if (taxableAmount < Number(coupon.min_order_inr)) {
    return { valid: false, error: `Minimum order ₹${coupon.min_order_inr} required for ${coupon.code}.` };
  }
  let discount = 0;
  if (coupon.type === 'flat') discount = Number(coupon.value);
  else discount = Math.round((taxableAmount * Number(coupon.value)) / 100);
  discount = Math.min(discount, Number(coupon.max_discount_inr || 500), taxableAmount);
  return { valid: true, discount };
}

// Public: List active promo codes (for cart hint)
router.get('/active', async (_req, res, next) => {
  try {
    const rows = await db.all('SELECT code, type, value, min_order_inr AS minOrder, max_discount_inr AS maxDiscount, description FROM coupons WHERE is_active = 1 ORDER BY id ASC');
    return res.json({ coupons: rows });
  } catch (err) { return next(err); }
});

// Public: Validate coupon against subtotal
router.post('/validate', validate(z.object({ code: z.string().trim().min(2).max(25), subtotal: z.coerce.number().min(0) })), async (req, res, next) => {
  try {
    const code = req.body.code.toUpperCase();
    const c = await db.get('SELECT * FROM coupons WHERE code = ?', [code]);
    const calc = computeDiscount(c, Math.round(req.body.subtotal));
    if (!calc.valid) return res.status(400).json({ error: calc.error });
    return res.json({ valid: true, code: c.code, discount: calc.discount, description: c.description });
  } catch (err) { return next(err); }
});

// Admin: Full CRUD
router.get('/', requireAdmin, async (_req, res, next) => {
  try {
    const rows = await db.all('SELECT * FROM coupons ORDER BY id DESC');
    return res.json({ coupons: rows });
  } catch (err) { return next(err); }
});

router.post('/', requireAdmin, validate(z.object({
  code: z.string().trim().min(3).max(24).transform((v) => v.toUpperCase().replace(/[^A-Z0-9]/g, '')),
  type: z.enum(['flat', 'percent']),
  value: z.coerce.number().int().min(1).max(2000),
  minOrder: z.coerce.number().int().min(0).max(50000).default(0),
  maxDiscount: z.coerce.number().int().min(1).max(5000).default(500),
  description: z.string().trim().max(120).optional().or(z.literal('')),
})), async (req, res, next) => {
  try {
    const d = req.body;
    await db.run(
      'INSERT INTO coupons (code, type, value, min_order_inr, max_discount_inr, description) VALUES (?, ?, ?, ?, ?, ?)',
      [d.code, d.type, d.value, d.minOrder, d.maxDiscount, d.description || `${d.type === 'flat' ? '₹' + d.value : d.value + '%'} off`]
    );
    await logAudit({ req, action: 'CREATE_COUPON', entity: 'coupon', entityId: d.code });
    return res.status(201).json({ ok: true });
  } catch (err) {
    if (/UNIQUE|duplicate key/i.test(String(err?.message || ''))) return res.status(409).json({ error: 'Coupon code already exists.' });
    return next(err);
  }
});

router.patch('/:id/toggle', requireAdmin, validate(z.object({ isActive: z.boolean() })), async (req, res, next) => {
  try {
    await db.run('UPDATE coupons SET is_active = ? WHERE id = ?', [dbBool(req.body.isActive), Number(req.params.id)]);
    return res.json({ ok: true });
  } catch (err) { return next(err); }
});

router.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    await db.run('DELETE FROM coupons WHERE id = ?', [Number(req.params.id)]);
    return res.json({ ok: true });
  } catch (err) { return next(err); }
});

module.exports = { router, computeDiscount };
