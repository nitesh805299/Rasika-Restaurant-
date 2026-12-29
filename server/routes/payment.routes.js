const crypto = require('node:crypto');
const express = require('express');
const { z } = require('zod');
const { db } = require('../db');
const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET, ALLOW_DEMO_UPI } = require('../config/env');
const { verifyRazorpaySignature, safeEqual } = require('../utils/security');
const { requireAdmin } = require('../middleware/auth');
const { broadcast } = require('../realtime');
const { emitWebhook } = require('../utils/webhooks');
const { logAudit } = require('../utils/audit');
const { validate } = require('../middleware/validate');

const router = express.Router();

// Public config so frontend knows if real Razorpay keys are configured
router.get('/config', (_req, res) => {
  const configured = Boolean(RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET);
  return res.json({
    razorpayEnabled: configured,
    demoUpiEnabled: ALLOW_DEMO_UPI && !configured,
    keyId: configured ? RAZORPAY_KEY_ID : null,
    mode: configured && RAZORPAY_KEY_ID.startsWith('rzp_live_') ? 'live' : 'test',
  });
});

// Create real Razorpay order from DB-verified INR amount (in paise!)
router.post('/create-order', validate(z.object({ orderCode: z.string().trim().min(4).max(20) })), async (req, res, next) => {
  try {
    if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
      return res.status(503).json({ error: 'Razorpay keys not configured yet. Add RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET in .env.' });
    }
    const order = await db.get('SELECT * FROM orders WHERE order_code = ?', [req.body.orderCode.toUpperCase()]);
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    if (order.payment_status === 'paid') return res.status(400).json({ error: 'Order already paid.' });

    const amountPaise = Number(order.total_inr) * 100;
    const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
    const rzRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: order.order_code,
        notes: { tableCode: order.table_code || 'online', orderType: order.order_type },
      }),
    });
    const rzData = await rzRes.json();
    if (!rzRes.ok) return res.status(502).json({ error: rzData.error?.description || 'Failed to create Razorpay order.' });

    await db.run('UPDATE orders SET razorpay_order_id = ? WHERE id = ?', [rzData.id, order.id]);
    return res.json({ razorpayOrderId: rzData.id, amount: amountPaise, currency: 'INR', keyId: RAZORPAY_KEY_ID });
  } catch (err) {
    return next(err);
  }
});

// Verify Razorpay HMAC-SHA256 signature on server before marking PAID & firing KOT!
router.post(
  '/verify',
  validate(
    z.object({
      orderCode: z.string().trim().min(4).max(20),
      razorpay_order_id: z.string().min(5),
      razorpay_payment_id: z.string().min(5),
      razorpay_signature: z.string().min(10),
    })
  ),
  async (req, res, next) => {
    try {
      const { orderCode, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
      const order = await db.get('SELECT * FROM orders WHERE order_code = ?', [orderCode.toUpperCase()]);
      if (!order || order.razorpay_order_id !== razorpay_order_id) {
        return res.status(400).json({ error: 'Order mismatch.' });
      }
      const valid = verifyRazorpaySignature({
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id,
        signature: razorpay_signature,
        secret: RAZORPAY_KEY_SECRET,
      });
      if (!valid) {
        await logAudit({ req, action: 'PAYMENT_SIGNATURE_FAILED', entity: 'order', entityId: order.order_code });
        return res.status(400).json({ error: 'Invalid payment signature!' });
      }

      await db.run(
        "UPDATE orders SET payment_status = 'paid', status = 'confirmed', razorpay_payment_id = ?, updated_at = datetime('now') WHERE id = ?",
        [razorpay_payment_id, order.id]
      );
      const updated = await db.get('SELECT * FROM orders WHERE id = ?', [order.id]);
      const items = await db.all('SELECT * FROM order_items WHERE order_id = ?', [order.id]);
      const payload = { ...updated, orderCode: updated.order_code, total: Number(updated.total_inr), items };
      broadcast('order.created', payload, ['kitchen', 'admin', 'display']);
      broadcast('order.created', { ...payload, customer_phone: undefined, customerPhone: String(payload.customer_phone || '').slice(0, 2) + '••••••' + String(payload.customer_phone || '').slice(-2) }, [`track:${updated.order_code}`]);
      emitWebhook('payment.verified', payload).catch(() => {});
      await logAudit({ req, action: 'PAYMENT_VERIFIED', entity: 'order', entityId: updated.order_code, metadata: { paymentId: razorpay_payment_id } });
      return res.json({ ok: true, orderCode: updated.order_code, status: 'confirmed', paymentStatus: 'paid' });
    } catch (err) {
      return next(err);
    }
  }
);

// Admin: Generate a real Razorpay Payment Link (UPI / Card) for any unpaid order!
router.post('/payment-link', requireAdmin, validate(z.object({ orderCode: z.string().trim().min(4).max(20) })), async (req, res, next) => {
  try {
    const order = await db.get('SELECT * FROM orders WHERE order_code = ?', [req.body.orderCode.toUpperCase()]);
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    if (order.payment_status === 'paid') return res.status(400).json({ error: 'Order is already paid.' });

    if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
      return res.json({
        configured: false,
        shortUrl: `${req.protocol}://${req.get('host')}/track/${order.order_code}`,
        message: 'Razorpay keys not set in .env yet — sharing order tracking link instead.',
      });
    }

    const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
    const cleanPhone = String(order.customer_phone || '').replace(/\D/g, '').slice(-10);
    const rzRes = await fetch('https://api.razorpay.com/v1/payment_links', {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: Number(order.total_inr) * 100,
        currency: 'INR',
        description: `Rasika Order ${order.order_code}`,
        reference_id: order.order_code,
        customer: { contact: cleanPhone.length === 10 ? `+91${cleanPhone}` : undefined },
        notify: { sms: false, email: false },
      }),
    });
    const rzData = await rzRes.json();
    if (!rzRes.ok) return res.status(502).json({ error: rzData.error?.description || 'Could not create payment link.' });
    await logAudit({ req, action: 'PAYMENT_LINK_CREATED', entity: 'order', entityId: order.order_code });
    return res.json({ configured: true, shortUrl: rzData.short_url, id: rzData.id });
  } catch (err) {
    return next(err);
  }
});

// Razorpay Server-to-Server Webhook (`payment.captured`)
// Confirms UPI/Card payment even if the guest closes their browser immediately!
router.post('/webhook', async (req, res, next) => {
  try {
    if (!RAZORPAY_WEBHOOK_SECRET) {
      return res.status(503).json({ error: 'RAZORPAY_WEBHOOK_SECRET is not configured.' });
    }
    const sig = req.headers['x-razorpay-signature'];
    const rawBody = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body || {});
    const expected = crypto.createHmac('sha256', RAZORPAY_WEBHOOK_SECRET).update(rawBody).digest('hex');
    if (!sig || !safeEqual(expected, String(sig))) {
      await logAudit({ req, action: 'RAZORPAY_WEBHOOK_BAD_SIG', entity: 'payment' });
      return res.status(400).json({ error: 'Invalid webhook signature.' });
    }

    const event = req.body?.event;
    if (event === 'payment.captured' || event === 'payment_link.paid') {
      const entity = req.body?.payload?.payment?.entity || {};
      const orderRef = req.body?.payload?.payment_link?.entity?.reference_id || entity?.notes?.orderCode || null;
      const rzOrderId = entity?.order_id || null;
      const order = orderRef
        ? await db.get('SELECT * FROM orders WHERE order_code = ?', [String(orderRef).toUpperCase()])
        : rzOrderId
          ? await db.get('SELECT * FROM orders WHERE razorpay_order_id = ?', [rzOrderId])
          : null;

      if (order && order.payment_status !== 'paid') {
        await db.run(
          "UPDATE orders SET payment_status = 'paid', status = CASE WHEN status = 'pending_otp' THEN 'confirmed' ELSE status END, razorpay_payment_id = ?, updated_at = datetime('now') WHERE id = ?",
          [entity.id || 'webhook', order.id]
        );
        const updated = await db.get('SELECT * FROM orders WHERE id = ?', [order.id]);
        const items = await db.all('SELECT * FROM order_items WHERE order_id = ?', [order.id]);
        const payload = { ...updated, orderCode: updated.order_code, total: Number(updated.total_inr), items };
        broadcast('order.created', payload, ['kitchen', 'admin', 'display']);
        broadcast('order.created', { ...payload, customer_phone: undefined, customerPhone: String(payload.customer_phone || '').slice(0, 2) + '••••••' + String(payload.customer_phone || '').slice(-2) }, [`track:${updated.order_code}`]);
        emitWebhook('payment.captured', payload).catch(() => {});
        await logAudit({ req, action: 'PAYMENT_WEBHOOK_CAPTURED', entity: 'order', entityId: updated.order_code });
      }
    }
    return res.json({ received: true });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
