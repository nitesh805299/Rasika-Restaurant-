const express = require('express');
const { z } = require('zod');
const { db } = require('../db');
const { RESTAURANT_NAME, RESTAURANT_CITY, RESTAURANT_GSTIN, N8N_WEBHOOK_URL, RAZORPAY_KEY_ID } = require('../config/env');
const { requireAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { hashPassword, verifyPassword } = require('../utils/security');
const { logAudit } = require('../utils/audit');
const { emitWebhook } = require('../utils/webhooks');

const router = express.Router();
router.use(requireAdmin);

router.get('/stats', async (_req, res, next) => {
  try {
    const rev = await db.get("SELECT COALESCE(SUM(total_inr), 0) AS revenue, COUNT(*) AS orders FROM orders WHERE status != 'cancelled'");
    const active = await db.get("SELECT COUNT(*) AS cnt FROM orders WHERE status IN ('confirmed','preparing','ready')");
    const soldOut = await db.get('SELECT COUNT(*) AS cnt FROM menu_items WHERE is_available = 0');
    const menuTotal = await db.get('SELECT COUNT(*) AS cnt FROM menu_items');
    const resCount = await db.get("SELECT COUNT(*) AS cnt FROM reservations WHERE status IN ('confirmed','seated')");
    const topItems = await db.all(
      'SELECT item_name AS name, SUM(quantity) AS qty, SUM(line_total_inr) AS revenue FROM order_items GROUP BY item_name ORDER BY qty DESC LIMIT 6'
    );
    const byCategory = await db.all(
      'SELECT oi.station, SUM(oi.line_total_inr) AS revenue FROM order_items oi GROUP BY oi.station ORDER BY revenue DESC'
    );
    return res.json({
      stats: {
        revenueInr: Number(rev?.revenue || 0),
        totalOrders: Number(rev?.orders || 0),
        activeOrders: Number(active?.cnt || 0),
        soldOutCount: Number(soldOut?.cnt || 0),
        menuTotal: Number(menuTotal?.cnt || 0),
        upcomingReservations: Number(resCount?.cnt || 0),
      },
      integrations: {
        razorpayConfigured: Boolean(RAZORPAY_KEY_ID),
        n8nConfigured: Boolean(N8N_WEBHOOK_URL),
        database: db.driver,
        restaurant: { name: RESTAURANT_NAME, city: RESTAURANT_CITY, gstin: RESTAURANT_GSTIN },
      },
      topItems: topItems.map((i) => ({ name: i.name, qty: Number(i.qty), revenue: Number(i.revenue) })),
      byStation: byCategory.map((c) => ({ station: c.station, revenue: Number(c.revenue) })),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/audit-logs', async (_req, res, next) => {
  try {
    const logs = await db.all('SELECT id, actor_email AS actorEmail, action, entity, entity_id AS entityId, ip_address AS ipAddress, created_at AS createdAt FROM audit_logs ORDER BY id DESC LIMIT 40');
    return res.json({ logs });
  } catch (err) {
    return next(err);
  }
});

router.get('/webhook-logs', async (_req, res, next) => {
  try {
    const logs = await db.all('SELECT id, event_type AS eventType, target_url AS targetUrl, status, response_code AS responseCode, error_message AS errorMessage, created_at AS createdAt FROM webhook_logs ORDER BY id DESC LIMIT 25');
    return res.json({ logs });
  } catch (err) {
    return next(err);
  }
});

router.post('/test-webhook', async (_req, res, next) => {
  try {
    const result = await emitWebhook('test.ping', { restaurant: RESTAURANT_NAME, message: 'Sample order payload from Rasika Admin.' });
    return res.json({ ok: true, result });
  } catch (err) {
    return next(err);
  }
});

// Downloadable Excel-compatible CSV GST & Sales Report!
function csvCell(v) {
  const s = String(v ?? '').replace(/"/g, '""');
  return `"${s}"`;
}
router.get('/export-csv', async (_req, res, next) => {
  try {
    const rows = await db.all('SELECT * FROM orders ORDER BY id DESC');
    const headers = ['Order Code', 'Token', 'Date (UTC)', 'Type', 'Table', 'Guest', 'Phone', 'Subtotal INR', 'Add-ons INR', 'Discount INR', 'Coupon', 'CGST 2.5%', 'SGST 2.5%', 'Packaging INR', 'Tip INR', 'Total INR', 'Payment Mode', 'Payment Status', 'Order Status'];
    const lines = [headers.map(csvCell).join(',')];
    for (const o of rows) {
      const halfGst = (Number(o.gst_inr || 0) / 2).toFixed(2);
      lines.push([
        o.order_code, o.token_number, o.created_at, o.order_type, o.table_code || '',
        o.customer_name, o.customer_phone, o.subtotal_inr, o.addon_total_inr, o.discount_inr || 0,
        o.coupon_code || '', halfGst, halfGst, o.packaging_inr, o.tip_inr || 0, o.total_inr,
        o.payment_method, o.payment_status, o.status,
      ].map(csvCell).join(','));
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="rasika-gst-sales-${new Date().toISOString().split('T')[0]}.csv"`);
    return res.send('\uFEFF' + lines.join('\r\n'));
  } catch (err) { return next(err); }
});

// Admin: Change own password securely (invalidates old refresh tokens!)
router.post('/change-password', validate(z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128).regex(/[A-Za-z]/, 'Include a letter.').regex(/[0-9]/, 'Include a number.'),
})), async (req, res, next) => {
  try {
    const user = await db.get('SELECT id, password_hash FROM users WHERE id = ?', [req.user.id]);
    const ok = await verifyPassword(req.body.currentPassword, user?.password_hash);
    if (!ok) return res.status(401).json({ error: 'Current password is incorrect.' });
    await db.run('UPDATE users SET password_hash = ? WHERE id = ?', [await hashPassword(req.body.newPassword), req.user.id]);
    await db.run("UPDATE refresh_tokens SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL", [req.user.id]);
    await logAudit({ req, action: 'ADMIN_PASSWORD_CHANGED', entity: 'user', entityId: req.user.id });
    return res.json({ ok: true, message: 'Password updated successfully.' });
  } catch (err) { return next(err); }
});

module.exports = router;
