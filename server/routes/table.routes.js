const express = require('express');
const QRCode = require('qrcode');
const { z } = require('zod');
const { db } = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { signTableCode, verifyTableSignature } = require('../utils/security');
const { broadcast } = require('../realtime');
const { logAudit } = require('../utils/audit');
const { emitWebhook } = require('../utils/webhooks');

const router = express.Router();

// Public: Validate a scanned table QR code signature
router.get('/verify/:tableCode', async (req, res, next) => {
  try {
    const code = String(req.params.tableCode || '').toUpperCase();
    const sig = String(req.query.sig || '');
    const table = await db.get('SELECT table_code, label, capacity, section, status, active_bill_group FROM restaurant_tables WHERE table_code = ?', [code]);
    if (!table) return res.status(404).json({ error: 'Table not found.' });
    const sigValid = verifyTableSignature(code, sig);
    return res.json({ table, sigValid });
  } catch (err) {
    return next(err);
  }
});

// Admin: Get all tables with signed QR URLs & SVG/DataURL QR images for instant printing!
router.get('/', requireAdmin, async (req, res, next) => {
  try {
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const rows = await db.all('SELECT * FROM restaurant_tables ORDER BY table_code ASC');
    const enriched = [];
    for (const t of rows) {
      const sig = signTableCode(t.table_code);
      const url = `${baseUrl}/t/${t.table_code}?sig=${sig}`;
      const qrDataUrl = await QRCode.toDataURL(url, {
        width: 240,
        margin: 1,
        color: { dark: '#161311', light: '#F6F2EA' },
      });
      // Running bill total if occupied
      let runningTotal = 0;
      let orderCount = 0;
      if (t.active_bill_group) {
        const bill = await db.get(
          "SELECT COALESCE(SUM(total_inr), 0) AS total, COUNT(*) AS cnt FROM orders WHERE bill_group_id = ? AND status != 'cancelled'",
          [t.active_bill_group]
        );
        runningTotal = Number(bill?.total || 0);
        orderCount = Number(bill?.cnt || 0);
      }
      enriched.push({
        id: t.id,
        tableCode: t.table_code,
        label: t.label,
        capacity: Number(t.capacity),
        section: t.section,
        status: t.status,
        activeBillGroup: t.active_bill_group,
        runningTotal,
        orderCount,
        qrUrl: url,
        qrDataUrl,
      });
    }
    return res.json({ tables: enriched });
  } catch (err) {
    return next(err);
  }
});

// Admin: Settle / Clear table bill
router.post('/:tableCode/clear', requireAdmin, async (req, res, next) => {
  try {
    const code = String(req.params.tableCode || '').toUpperCase();
    const table = await db.get('SELECT * FROM restaurant_tables WHERE table_code = ?', [code]);
    if (!table) return res.status(404).json({ error: 'Table not found.' });

    if (table.active_bill_group) {
      await db.run(
        "UPDATE orders SET status = 'completed', payment_status = 'paid', updated_at = datetime('now') WHERE bill_group_id = ? AND status != 'cancelled'",
        [table.active_bill_group]
      );
    }
    await db.run("UPDATE restaurant_tables SET status = 'available', active_bill_group = NULL, updated_at = datetime('now') WHERE table_code = ?", [code]);
    broadcast('table.updated', { tableCode: code, status: 'available' }, ['admin', 'kitchen']);
    await logAudit({ req, action: 'SETTLE_TABLE_BILL', entity: 'table', entityId: code });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:tableCode/status', requireAdmin, validate(z.object({ status: z.enum(['available', 'occupied', 'bill_requested']) })), async (req, res, next) => {
  try {
    const code = String(req.params.tableCode || '').toUpperCase();
    await db.run("UPDATE restaurant_tables SET status = ?, updated_at = datetime('now') WHERE table_code = ?", [req.body.status, code]);
    broadcast('table.updated', { tableCode: code, status: req.body.status }, ['admin']);
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// Privacy-safe helper: builds combined table bill with ZERO guest names/phone numbers inside the bill body
async function buildPrivacySafeCombinedBill(code) {
  const table = await db.get('SELECT * FROM restaurant_tables WHERE table_code = ?', [code]);
  if (!table || !table.active_bill_group) return null;
  const rows = await db.all("SELECT * FROM orders WHERE bill_group_id = ? AND status != 'cancelled' ORDER BY id ASC", [table.active_bill_group]);
  if (!rows.length) return null;

  const rounds = [];
  let subtotal = 0, discount = 0, gst = 0, tip = 0, combinedTotal = 0, paidTotal = 0;
  const recipientTargets = [];

  for (let i = 0; i < rows.length; i++) {
    const o = rows[i];
    const items = await db.all('SELECT item_name AS name, quantity, line_total_inr AS lineTotal FROM order_items WHERE order_id = ? ORDER BY id ASC', [o.id]);
    const oSub = Number(o.subtotal_inr) + Number(o.addon_total_inr);
    subtotal += oSub;
    discount += Number(o.discount_inr || 0);
    gst += Number(o.gst_inr || 0);
    tip += Number(o.tip_inr || 0);
    combinedTotal += Number(o.total_inr || 0);
    if (o.payment_status === 'paid') paidTotal += Number(o.total_inr || 0);

    rounds.push({
      round: i + 1,
      orderCode: o.order_code,
      tokenNumber: Number(o.token_number),
      paymentStatus: o.payment_status,
      roundTotal: Number(o.total_inr),
      items: items.map((it) => ({ name: it.name, quantity: Number(it.quantity), lineTotal: Number(it.lineTotal) })),
    });

    // Delivery routing metadata kept strictly separate — NEVER included in bill text!
    const cleanPhone = String(o.customer_phone || '').replace(/\D/g, '').slice(-10);
    if (cleanPhone.length === 10 && !recipientTargets.some((t) => t.orderCode === o.order_code)) {
      recipientTargets.push({ orderCode: o.order_code, phone: `91${cleanPhone}` });
    }
  }

  return {
    bill: {
      tableCode: code,
      billGroupId: table.active_bill_group,
      roundCount: rounds.length,
      rounds,
      subtotal,
      discount,
      gst,
      cgst: Number((gst / 2).toFixed(2)),
      sgst: Number((gst / 2).toFixed(2)),
      tip,
      combinedTotal,
      paidTotal,
      dueTotal: combinedTotal - paidTotal,
    },
    recipientTargets,
  };
}

// Admin: Privacy-safe Combined Table GST Bill (no guest names or phone numbers in bill!)
router.get('/:tableCode/combined-bill', requireAdmin, async (req, res, next) => {
  try {
    const code = String(req.params.tableCode || '').toUpperCase();
    const built = await buildPrivacySafeCombinedBill(code);
    if (!built) return res.status(404).json({ error: 'No active bill on this table.' });
    return res.json({ bill: built.bill, recipients: built.recipientTargets });
  } catch (err) {
    return next(err);
  }
});

// Admin: Fire privacy-safe Combined Table Bill webhook to n8n (for automatic WhatsApp send)
router.post('/:tableCode/send-combined-bill', requireAdmin, async (req, res, next) => {
  try {
    const code = String(req.params.tableCode || '').toUpperCase();
    const built = await buildPrivacySafeCombinedBill(code);
    if (!built) return res.status(404).json({ error: 'No active bill on this table.' });
    // Each recipient gets their own webhook event containing only the anonymous combined bill + their own target phone
    const deliveries = [];
    for (const r of built.recipientTargets) {
      const result = await emitWebhook('table.combined_bill', {
        targetPhone: r.phone,
        yourOrderCode: r.orderCode,
        combinedBill: built.bill, // ZERO names or other guests' phone numbers!
      });
      deliveries.push({ orderCode: r.orderCode, ...result });
    }
    await logAudit({ req, action: 'SEND_COMBINED_BILL', entity: 'table', entityId: code, metadata: { count: deliveries.length } });
    return res.json({ ok: true, deliveries });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
