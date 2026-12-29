const crypto = require('node:crypto');
const express = require('express');
const { z } = require('zod');
const { db } = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { emitWebhook } = require('../utils/webhooks');
const { broadcast } = require('../realtime');

const router = express.Router();

const resSchema = z.object({
  guestName: z.string().trim().min(2).max(80),
  guestPhone: z.string().trim().regex(/^(\+91[\s-]?)?[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number.'),
  guestEmail: z.string().trim().email().optional().or(z.literal('')),
  partySize: z.coerce.number().int().min(1).max(20),
  tablesNeeded: z.coerce.number().int().min(1).max(10).default(1),
  seatingPref: z.string().trim().max(40).optional().or(z.literal('')),
  reservationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid date.'),
  timeSlot: z.string().trim().min(3).max(20),
  occasion: z.string().trim().max(40).optional().or(z.literal('')),
  specialRequest: z.string().trim().max(250).optional().or(z.literal('')),
});

router.post('/', validate(resSchema), async (req, res, next) => {
  try {
    const d = req.body;
    const code = `RS-${crypto.randomInt(10000, 99999)}`;
    await db.run(
      `INSERT INTO reservations (reservation_code, guest_name, guest_phone, guest_email, party_size, tables_needed, seating_pref, reservation_date, time_slot, occasion, special_request)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [code, d.guestName, d.guestPhone, d.guestEmail || null, d.partySize, d.tablesNeeded, d.seatingPref || null, d.reservationDate, d.timeSlot, d.occasion || null, d.specialRequest || null]
    );
    const payload = { reservationCode: code, ...d };
    broadcast('reservation.created', payload, ['admin']);
    emitWebhook('reservation.created', payload).catch(() => {});
    return res.status(201).json({ reservation: payload });
  } catch (err) {
    return next(err);
  }
});

router.get('/', requireAdmin, async (_req, res, next) => {
  try {
    const rows = await db.all('SELECT * FROM reservations ORDER BY id DESC LIMIT 60');
    return res.json({ reservations: rows });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id/status', requireAdmin, validate(z.object({ status: z.enum(['confirmed', 'seated', 'completed', 'cancelled']) })), async (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    await db.run('UPDATE reservations SET status = ? WHERE id = ?', [req.body.status, id]);
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
