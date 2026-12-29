const crypto = require('node:crypto');
const express = require('express');
const { z } = require('zod');
const { db, dbBool } = require('../db');
const {
  ALLOW_DEMO_UPI,
  ENABLE_STRICT_GEOFENCE,
  RESTAURANT_LAT,
  RESTAURANT_LNG,
  GEOFENCE_RADIUS_METERS,
} = require('../config/env');
const { verifyTableSignature, haversineMeters } = require('../utils/security');
const { requireAdmin, requireKitchenOrAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { orderLimiter } = require('../middleware/rateLimit');
const { broadcast } = require('../realtime');
const { emitWebhook } = require('../utils/webhooks');
const { logAudit } = require('../utils/audit');
const { computeDiscount } = require('./coupon.routes');

const router = express.Router();

const createOrderSchema = z.object({
  orderType: z.enum(['dine_in', 'takeaway', 'delivery']),
  tableCode: z.string().trim().max(10).optional().nullable(),
  tableSig: z.string().trim().max(40).optional().nullable(),
  customerName: z.string().trim().min(2, 'Please enter your name.').max(80),
  customerPhone: z.string().trim().regex(/^(\+91[\s-]?)?[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number.'),
  deliveryAddress: z.string().trim().max(260).optional().nullable(),
  notes: z.string().trim().max(200).optional().nullable(),
  paymentMethod: z.enum(['RAZORPAY', 'UPI_TEST', 'COUNTER']),
  idempotencyKey: z.string().trim().min(8).max(100).optional().nullable(),
  couponCode: z.string().trim().max(25).optional().nullable(),
  tipInr: z.coerce.number().int().min(0).max(5000).optional(),
  geo: z.object({ lat: z.number(), lng: z.number() }).optional().nullable(),
  items: z
    .array(
      z.object({
        menuItemId: z.coerce.number().int().positive(),
        quantity: z.coerce.number().int().min(1).max(20),
        spiceLevel: z.enum(['Mild', 'Medium', 'Spicy']).optional(),
        isJain: z.boolean().optional(),
        addonIds: z.array(z.string().max(40)).max(6).optional(),
        prepNote: z.string().trim().max(120).optional(),
      })
    )
    .min(1, 'Your order is empty.')
    .max(30),
});

async function hydrateOrders(orders) {
  const out = [];
  for (const o of orders) {
    const items = await db.all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC', [o.id]);
    out.push({
      id: Number(o.id),
      orderCode: o.order_code,
      tokenNumber: Number(o.token_number),
      orderType: o.order_type,
      tableCode: o.table_code,
      billGroupId: o.bill_group_id,
      customerName: o.customer_name,
      customerPhone: o.customer_phone,
      deliveryAddress: o.delivery_address,
      notes: o.notes,
      paymentMethod: o.payment_method,
      paymentStatus: o.payment_status,
      status: o.status,
      subtotal: Number(o.subtotal_inr),
      addonTotal: Number(o.addon_total_inr),
      discount: Number(o.discount_inr || 0),
      couponCode: o.coupon_code || null,
      tip: Number(o.tip_inr || 0),
      gst: Number(o.gst_inr),
      packaging: Number(o.packaging_inr),
      total: Number(o.total_inr),
      geoVerified: Boolean(o.geo_verified),
      createdAt: o.created_at,
      items: items.map((i) => ({
        id: Number(i.id),
        menuItemId: i.menu_item_id,
        name: i.item_name,
        station: i.station,
        quantity: Number(i.quantity),
        unitPrice: Number(i.unit_price_inr),
        addons: JSON.parse(i.addons_json || '[]'),
        spiceLevel: i.spice_level,
        isJain: Boolean(i.is_jain),
        prepNote: i.prep_note,
        lineTotal: Number(i.line_total_inr),
      })),
    });
  }
  return out;
}

// Public: Place order (server-side INR calculation, signed QR verification, multi-round table bill merging!)
router.post('/', orderLimiter, validate(createOrderSchema), async (req, res, next) => {
  try {
    const d = req.body;
    const rawIdem = req.headers['idempotency-key'] || d.idempotencyKey || null;
    const idempotencyKey = typeof rawIdem === 'string' && rawIdem.trim().length >= 8 ? rawIdem.trim().slice(0, 100) : null;

    // Double-Tap / Slow-4G retry protection: return existing order instead of duplicating KOT!
    if (idempotencyKey) {
      const existing = await db.get('SELECT * FROM orders WHERE idempotency_key = ?', [idempotencyKey]);
      if (existing) {
        const [hydrated] = await hydrateOrders([existing]);
        return res.status(200).json({ order: hydrated, duplicate: true });
      }
    }

    let tableCode = null;
    let geoVerified = false;

    if (d.paymentMethod === 'UPI_TEST' && !ALLOW_DEMO_UPI) {
      return res.status(403).json({ error: 'Demo UPI is disabled in production. Please use Razorpay or Pay at Counter.' });
    }

    if (d.orderType === 'dine_in') {
      if (!d.tableCode) return res.status(400).json({ error: 'Table code is required for dine-in orders.' });
      tableCode = d.tableCode.toUpperCase();
      if (d.tableSig && !verifyTableSignature(tableCode, d.tableSig)) {
        await logAudit({ req, action: 'INVALID_QR_SIGNATURE', entity: 'table', entityId: tableCode });
        return res.status(403).json({ error: 'Invalid or tampered table QR signature.' });
      }
      if (d.geo) {
        const dist = haversineMeters(d.geo.lat, d.geo.lng, RESTAURANT_LAT, RESTAURANT_LNG);
        if (dist <= GEOFENCE_RADIUS_METERS) geoVerified = true;
        else if (ENABLE_STRICT_GEOFENCE) {
          return res.status(403).json({ error: `Location check failed (${Math.round(dist)}m away). Please order from inside the restaurant.` });
        }
      }
    }
    if (d.orderType === 'delivery' && (!d.deliveryAddress || d.deliveryAddress.length < 8)) {
      return res.status(400).json({ error: 'Please enter a complete delivery address.' });
    }

    const toUtcMs = (ts) => {
      if (!ts) return 0;
      if (ts instanceof Date) return ts.getTime();
      const s = String(ts).trim();
      const iso = s.includes('T') ? s : s.replace(' ', 'T') + 'Z';
      const ms = Date.parse(iso);
      return Number.isFinite(ms) ? ms : 0;
    };
    const normPhone10 = (p) => String(p || '').replace(/\D/g, '').slice(-10);
    const sigLines = (arr) =>
      arr
        .map((l) => {
          const addons = Array.isArray(l.addons)
            ? l.addons.map((a) => String(a.name || '')).sort().join(',')
            : '';
          return `${l.menuItemId}|${l.quantity}|${l.spiceLevel || 'Medium'}|${Boolean(l.isJain)}|${addons}|${String(l.prepNote || '').trim()}`;
        })
        .sort()
        .join(';;');

    const result = await db.withTransaction(async (tx) => {
      let subtotal = 0;
      let addonTotal = 0;
      const lines = [];

      for (const reqItem of d.items) {
        const menu = await tx.get('SELECT * FROM menu_items WHERE id = ? AND is_available = 1', [reqItem.menuItemId]);
        if (!menu) {
          const err = new Error('One selected dish just sold out or is unavailable.');
          err.status = 409;
          throw err;
        }
        let availMods = [];
        try { availMods = JSON.parse(menu.modifiers_json || '[]'); } catch { availMods = []; }
        const chosenAddons = [];
        let perItemAddonCost = 0;
        for (const aid of reqItem.addonIds || []) {
          const mod = availMods.find((m) => m.id === aid);
          if (mod) {
            chosenAddons.push({ name: mod.name, price: Number(mod.price) });
            perItemAddonCost += Number(mod.price);
          }
        }
        const unitPrice = Number(menu.price_inr);
        const lineSub = unitPrice * reqItem.quantity;
        const lineAddons = perItemAddonCost * reqItem.quantity;
        subtotal += lineSub;
        addonTotal += lineAddons;
        lines.push({
          menuItemId: menu.id,
          name: menu.name,
          station: menu.station,
          quantity: reqItem.quantity,
          unitPrice,
          addons: chosenAddons,
          spiceLevel: reqItem.spiceLevel || 'Medium',
          isJain: dbBool(reqItem.isJain && Boolean(menu.jain_available)),
          prepNote: reqItem.prepNote || null,
          lineTotal: lineSub + lineAddons,
        });
      }

      const rawTaxable = subtotal + addonTotal;
      // Automatic tiered order discounts: ₹1000+ => 20% OFF, ₹2000+ => 25% OFF
      let autoDiscount = 0;
      let autoCode = null;
      if (rawTaxable >= 2000) {
        autoDiscount = Math.round(rawTaxable * 0.25);
        autoCode = 'AUTO25';
      } else if (rawTaxable >= 1000) {
        autoDiscount = Math.round(rawTaxable * 0.20);
        autoCode = 'AUTO20';
      }

      let couponDiscount = 0;
      let validCoupon = null;
      if (d.couponCode) {
        const c = await tx.get('SELECT * FROM coupons WHERE code = ?', [d.couponCode.toUpperCase()]);
        const calc = computeDiscount(c, rawTaxable);
        if (calc.valid) {
          couponDiscount = calc.discount;
          validCoupon = c;
        }
      }

      // Apply whichever SINGLE discount is best for the guest (no unfair stacking!)
      let discountInr = 0;
      let appliedCoupon = null;
      let couponIdToIncrement = null;
      if (autoDiscount >= couponDiscount && autoDiscount > 0) {
        discountInr = autoDiscount;
        appliedCoupon = autoCode;
      } else if (validCoupon && couponDiscount > 0) {
        discountInr = couponDiscount;
        appliedCoupon = validCoupon.code;
        couponIdToIncrement = validCoupon.id;
      }
      const taxable = Math.max(0, rawTaxable - discountInr);
      const gst = Math.round(taxable * 0.05); // 5% Restaurant GST (2.5% CGST + 2.5% SGST)
      const packaging = d.orderType === 'dine_in' ? 0 : 25;
      const tipInr = Math.max(0, Math.min(5000, Number(d.tipInr || 0)));
      const total = taxable + gst + packaging + tipInr;

      // 60-second identical-order guard (stops accidental multi-taps, Back button, or lost idempotency key!)
      const targetPhone10 = normPhone10(d.customerPhone);
      const targetSig = sigLines(lines);
      const recentRows = await tx.all(
        "SELECT * FROM orders WHERE order_type = ? AND total_inr = ? AND status != 'cancelled' ORDER BY id DESC LIMIT 15",
        [d.orderType, total]
      );
      for (const prev of recentRows) {
        if (Date.now() - toUtcMs(prev.created_at) > 60_000) continue;
        if (normPhone10(prev.customer_phone) !== targetPhone10) continue;
        if ((prev.table_code || null) !== (tableCode || null)) continue;
        const [hydratedPrev] = await hydrateOrders([prev]);
        if (sigLines(hydratedPrev.items) === targetSig) {
          return { order: hydratedPrev, duplicate: true };
        }
      }

      if (couponIdToIncrement) {
        await tx.run('UPDATE coupons SET usage_count = usage_count + 1 WHERE id = ?', [couponIdToIncrement]);
      }

      // Multi-round running table bill grouping!
      let billGroupId = null;
      if (tableCode) {
        const tbl = await tx.get('SELECT * FROM restaurant_tables WHERE table_code = ?', [tableCode]);
        if (!tbl) {
          const err = new Error(`Table ${tableCode} does not exist.`);
          err.status = 404;
          throw err;
        }
        billGroupId = tbl.active_bill_group || `BILL-${tableCode}-${Date.now().toString(36).toUpperCase()}`;
        await tx.run("UPDATE restaurant_tables SET status = 'occupied', active_bill_group = ?, updated_at = datetime('now') WHERE table_code = ?", [billGroupId, tableCode]);
      }

      const tokenRow = await tx.get('SELECT COALESCE(MAX(token_number), 100) + 1 AS next_tok FROM orders');
      const tokenNumber = Number(tokenRow?.next_tok || 101);
      const orderCode = `RK-${crypto.randomInt(1000, 9999)}${tokenNumber % 10}`;
      const paymentStatus = d.paymentMethod === 'UPI_TEST' ? 'paid' : 'pending';
      const status = d.paymentMethod === 'RAZORPAY' ? 'pending_otp' : 'confirmed';

      const info = await tx.run(
        `INSERT INTO orders
          (order_code, idempotency_key, token_number, order_type, table_code, bill_group_id, customer_name, customer_phone, delivery_address, notes, payment_method, payment_status, status, subtotal_inr, addon_total_inr, coupon_code, discount_inr, tip_inr, gst_inr, packaging_inr, total_inr, geo_verified)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [orderCode, idempotencyKey, tokenNumber, d.orderType, tableCode, billGroupId, d.customerName, d.customerPhone, d.deliveryAddress || null, d.notes || null, d.paymentMethod, paymentStatus, status, subtotal, addonTotal, appliedCoupon, discountInr, tipInr, gst, packaging, total, dbBool(geoVerified)]
      );

      for (const l of lines) {
        await tx.run(
          `INSERT INTO order_items (order_id, menu_item_id, item_name, station, quantity, unit_price_inr, addons_json, spice_level, is_jain, prep_note, line_total_inr)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [info.lastInsertRowid, l.menuItemId, l.name, l.station, l.quantity, l.unitPrice, JSON.stringify(l.addons), l.spiceLevel, l.isJain, l.prepNote, l.lineTotal]
        );
      }

      const row = await tx.get('SELECT * FROM orders WHERE id = ?', [info.lastInsertRowid]);
      return { order: (await hydrateOrders([row]))[0], duplicate: false };
    });

    if (result.duplicate) {
      return res.status(200).json({ order: result.order, duplicate: true });
    }
    const created = result.order;

    if (created.status === 'confirmed') {
      broadcast('order.created', created, ['kitchen', 'admin', 'display']);
      if (tableCode) broadcast('table.updated', { tableCode, status: 'occupied' }, ['admin']);
      emitWebhook('order.created', created).catch(() => {});
    }

    await logAudit({ req, action: 'ORDER_CREATED', entity: 'order', entityId: created.orderCode, metadata: { total: created.total, type: created.orderType, tableCode } });
    return res.status(201).json({ order: created });
  } catch (err) {
    // Handle exact simultaneous double-submit race on UNIQUE(idempotency_key)
    const rawIdem = req.headers['idempotency-key'] || req.body?.idempotencyKey;
    if (rawIdem && /UNIQUE|duplicate key/i.test(String(err?.message || ''))) {
      const existing = await db.get('SELECT * FROM orders WHERE idempotency_key = ?', [String(rawIdem).trim()]);
      if (existing) {
        const [hydrated] = await hydrateOrders([existing]);
        return res.status(200).json({ order: hydrated, duplicate: true });
      }
    }
    return next(err);
  }
});

// Public: Live Order Tracker by order code
router.get('/track/:orderCode', async (req, res, next) => {
  try {
    const code = String(req.params.orderCode || '').toUpperCase();
    const row = await db.get('SELECT * FROM orders WHERE order_code = ?', [code]);
    if (!row) return res.status(404).json({ error: 'Order not found.' });
    const [order] = await hydrateOrders([row]);
    // Mask phone on public tracking endpoint for privacy
    order.customerPhone = order.customerPhone.slice(0, 2) + '••••••' + order.customerPhone.slice(-2);
    return res.json({ order });
  } catch (err) {
    return next(err);
  }
});

// Public: Privacy-safe Running Bill summary for a table (NO guest names or phone numbers exposed!)
router.get('/table-bill/:tableCode', async (req, res, next) => {
  try {
    const code = String(req.params.tableCode || '').toUpperCase();
    const tbl = await db.get('SELECT table_code, active_bill_group, status FROM restaurant_tables WHERE table_code = ?', [code]);
    if (!tbl || !tbl.active_bill_group) return res.json({ tableCode: code, orders: [], combinedTotal: 0, paidTotal: 0, dueTotal: 0 });
    const rows = await db.all("SELECT * FROM orders WHERE bill_group_id = ? AND status != 'cancelled' ORDER BY id ASC", [tbl.active_bill_group]);
    const rawOrders = await hydrateOrders(rows);
    // Strip ALL PII (no names, no phone numbers, no addresses)
    const orders = rawOrders.map((o, idx) => ({
      round: idx + 1,
      orderCode: o.orderCode,
      tokenNumber: o.tokenNumber,
      status: o.status,
      paymentStatus: o.paymentStatus,
      subtotal: o.subtotal,
      addonTotal: o.addonTotal,
      discount: o.discount,
      gst: o.gst,
      tip: o.tip,
      total: o.total,
      items: o.items.map((i) => ({ name: i.name, quantity: i.quantity, lineTotal: i.lineTotal, spiceLevel: i.spiceLevel, isJain: i.isJain })),
    }));
    const combinedTotal = orders.reduce((s, o) => s + o.total, 0);
    const paidTotal = orders.filter((o) => o.paymentStatus === 'paid').reduce((s, o) => s + o.total, 0);
    return res.json({ tableCode: code, orders, combinedTotal, paidTotal, dueTotal: combinedTotal - paidTotal });
  } catch (err) {
    return next(err);
  }
});

// Public: Request bill for a table
router.post('/table-bill/:tableCode/request', async (req, res, next) => {
  try {
    const code = String(req.params.tableCode || '').toUpperCase();
    await db.run("UPDATE restaurant_tables SET status = 'bill_requested', updated_at = datetime('now') WHERE table_code = ?", [code]);
    broadcast('table.updated', { tableCode: code, status: 'bill_requested' }, ['admin', 'kitchen']);
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// Public: Token Pickup Display Board (masked customer details)
router.get('/display-board', async (_req, res, next) => {
  try {
    const rows = await db.all(
      "SELECT order_code, token_number, order_type, table_code, status, updated_at FROM orders WHERE status IN ('confirmed', 'preparing', 'ready') ORDER BY id DESC LIMIT 30"
    );
    return res.json({
      preparing: rows.filter((r) => r.status === 'confirmed' || r.status === 'preparing'),
      ready: rows.filter((r) => r.status === 'ready'),
    });
  } catch (err) {
    return next(err);
  }
});

// Kitchen / Admin: Active KDS Orders + Aggregated Batch Summary
router.get('/kds', requireKitchenOrAdmin, async (_req, res, next) => {
  try {
    const rows = await db.all(
      "SELECT * FROM orders WHERE status IN ('confirmed', 'preparing', 'ready') ORDER BY id ASC"
    );
    const orders = await hydrateOrders(rows);
    // Aggregated item batch view (Petpooja-inspired!)
    const batch = {};
    for (const o of orders) {
      if (o.status === 'ready') continue;
      for (const i of o.items) {
        const key = `${i.station}::${i.name}`;
        if (!batch[key]) batch[key] = { station: i.station, name: i.name, totalQty: 0 };
        batch[key].totalQty += i.quantity;
      }
    }
    return res.json({ orders, batchSummary: Object.values(batch).sort((a, b) => b.totalQty - a.totalQty) });
  } catch (err) {
    return next(err);
  }
});

// Admin: All recent orders
router.get('/', requireAdmin, async (_req, res, next) => {
  try {
    const rows = await db.all('SELECT * FROM orders ORDER BY id DESC LIMIT 100');
    return res.json({ orders: await hydrateOrders(rows) });
  } catch (err) {
    return next(err);
  }
});

// Kitchen / Admin: Advance order status live
router.patch('/:id/status', requireKitchenOrAdmin, validate(z.object({ status: z.enum(['confirmed', 'preparing', 'ready', 'served', 'completed', 'cancelled']) })), async (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    const ex = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    if (!ex) return res.status(404).json({ error: 'Order not found.' });
    // Only Admin can cancel (anti-pilferage protection!)
    if (req.body.status === 'cancelled' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Only Owner/Admin can cancel an order.' });
    }
    await db.run("UPDATE orders SET status = ?, updated_at = datetime('now') WHERE id = ?", [req.body.status, id]);
    const [updated] = await hydrateOrders([await db.get('SELECT * FROM orders WHERE id = ?', [id])]);
    broadcast('order.updated', updated, ['kitchen', 'admin', 'display']);
    broadcast('order.updated', { ...updated, customerPhone: updated.customerPhone.slice(0, 2) + '••••••' + updated.customerPhone.slice(-2) }, [`track:${updated.orderCode}`]);
    if (req.body.status === 'ready') emitWebhook('order.ready', updated).catch(() => {});
    await logAudit({ req, action: 'ORDER_STATUS_CHANGED', entity: 'order', entityId: ex.order_code, metadata: { from: ex.status, to: req.body.status } });
    return res.json({ order: updated });
  } catch (err) {
    return next(err);
  }
});

// Admin: Toggle order payment status (e.g. Mark Paid after cash/UPI received before sending WhatsApp PAID bill!)
router.patch('/:id/payment', requireAdmin, validate(z.object({ paymentStatus: z.enum(['paid', 'pending']) })), async (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    const ex = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    if (!ex) return res.status(404).json({ error: 'Order not found.' });
    await db.run(
      "UPDATE orders SET payment_status = ?, status = CASE WHEN ? = 'paid' AND status = 'pending_otp' THEN 'confirmed' ELSE status END, updated_at = datetime('now') WHERE id = ?",
      [req.body.paymentStatus, req.body.paymentStatus, id]
    );
    const [updated] = await hydrateOrders([await db.get('SELECT * FROM orders WHERE id = ?', [id])]);
    broadcast('order.updated', updated, ['kitchen', 'admin', 'display']);
    broadcast('order.updated', { ...updated, customerPhone: updated.customerPhone.slice(0, 2) + '••••••' + updated.customerPhone.slice(-2) }, [`track:${updated.orderCode}`]);
    await logAudit({ req, action: 'ORDER_PAYMENT_UPDATED', entity: 'order', entityId: ex.order_code, metadata: { from: ex.payment_status, to: req.body.paymentStatus } });
    return res.json({ order: updated });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
