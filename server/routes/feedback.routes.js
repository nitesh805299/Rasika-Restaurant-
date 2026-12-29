const express = require('express');
const { z } = require('zod');
const { db } = require('../db');
const { GOOGLE_REVIEW_URL } = require('../config/env');
const { requireAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { broadcast } = require('../realtime');
const { emitWebhook } = require('../utils/webhooks');

const router = express.Router();

// Smart Google Review Funnel:
// 4-5 stars -> routes guest to public Google Review URL
// 1-3 stars -> stores private recovery alert ONLY in Owner Admin!
router.post('/', validate(z.object({
  orderCode: z.string().trim().max(24).optional().or(z.literal('')),
  guestName: z.string().trim().max(80).optional().or(z.literal('')),
  guestPhone: z.string().trim().max(20).optional().or(z.literal('')),
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().max(500).optional().or(z.literal('')),
})), async (req, res, next) => {
  try {
    const d = req.body;
    const routedTo = d.rating >= 4 ? 'google' : 'private';
    await db.run(
      'INSERT INTO feedback (order_code, guest_name, guest_phone, rating, comment, routed_to) VALUES (?, ?, ?, ?, ?, ?)',
      [d.orderCode || null, d.guestName || 'Guest', d.guestPhone || null, d.rating, d.comment || null, routedTo]
    );
    if (routedTo === 'private') {
      broadcast('feedback.alert', { orderCode: d.orderCode, rating: d.rating, comment: d.comment }, ['admin']);
      emitWebhook('feedback.negative', d).catch(() => {});
    }
    return res.status(201).json({
      ok: true,
      routedTo,
      googleReviewUrl: routedTo === 'google' ? GOOGLE_REVIEW_URL : null,
      message: routedTo === 'google'
        ? 'Thank you for loving Rasika! Would you share your review on Google?'
        : 'Thank you for telling us honestly. Our manager has received your note privately.',
    });
  } catch (err) { return next(err); }
});

router.get('/', requireAdmin, async (_req, res, next) => {
  try {
    const rows = await db.all('SELECT * FROM feedback ORDER BY id DESC LIMIT 60');
    return res.json({ feedback: rows });
  } catch (err) { return next(err); }
});

router.patch('/:id/resolve', requireAdmin, async (req, res, next) => {
  try {
    await db.run("UPDATE feedback SET status = 'resolved' WHERE id = ?", [Number(req.params.id)]);
    return res.json({ ok: true });
  } catch (err) { return next(err); }
});

module.exports = router;
