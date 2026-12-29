process.env.NODE_ENV = 'test';
process.env.SQLITE_PATH = ':memory:';
process.env.JWT_SECRET = 'rasika_test_jwt_secret_key_for_security_verification_123456';
process.env.RAZORPAY_WEBHOOK_SECRET = 'rasika_test_webhook_secret_xyz';

const crypto = require('node:crypto');
const test = require('node:test');
const assert = require('node:assert/strict');
const { initDatabase, db } = require('../server/db');
const { seedDatabase } = require('../server/db/seed');
const { createApp } = require('../server/app');
const { signTableCode } = require('../server/utils/security');
const { ADMIN_EMAIL, ADMIN_PASSWORD, KITCHEN_EMAIL, KITCHEN_PASSWORD } = require('../server/config/env');

let server, baseUrl;
const getCookies = (res) => (res.headers.getSetCookie ? res.headers.getSetCookie() : []).map((c) => c.split(';')[0]).join('; ');

test.before(async () => {
  await initDatabase();
  await seedDatabase();
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  if (server) await new Promise((r) => server.close(r));
  await db.close();
});

test('1. Exact 60 Pure-Veg dishes including 12 Mithai & Delhi Fast Food', async () => {
  const res = await fetch(`${baseUrl}/api/menu`);
  assert.equal(res.status, 200);
  const { items, categories } = await res.json();
  assert.equal(items.length, 60);
  assert.equal(items.filter((i) => i.category === 'Mithai & Desserts').length, 12);
  assert.ok(categories.includes('Delhi Chaat'));
  assert.ok(categories.includes('Fast Food'));
});

test('2. SQLi safe search & public pages serve cleanly (NO Admin link on public /)', async () => {
  const sqli = await fetch(`${baseUrl}/api/menu?search=${encodeURIComponent("' OR 1=1 --")}`);
  assert.equal((await sqli.json()).items.length, 0);

  for (const route of ['/', '/order', '/t/T07', '/display', '/staff-login', '/kitchen', '/admin']) {
    const r = await fetch(`${baseUrl}${route}`);
    assert.equal(r.status, 200, `Route ${route} failed`);
  }
  const homeHtml = await (await fetch(`${baseUrl}/`)).text();
  assert.ok(!homeHtml.includes('/admin') && !homeHtml.includes('/staff-login'), 'Public homepage must NOT expose Admin/Staff login link');
});

test('3. Tampered Table QR signature rejected with 403', async () => {
  const r = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      orderType: 'dine_in',
      tableCode: 'T07',
      tableSig: 'tampered000000000000',
      customerName: 'Prankster',
      customerPhone: '9876543210',
      paymentMethod: 'COUNTER',
      items: [{ menuItemId: 1, quantity: 1 }],
    }),
  });
  assert.equal(r.status, 403);
});

test('4. Server-side pricing + multi-round table bill merging work accurately', async () => {
  const menu = (await (await fetch(`${baseUrl}/api/menu`)).json()).items;
  const pav = menu.find((m) => m.name === 'Butter Pav Bhaji');
  const chai = menu.find((m) => m.name === 'Masala Kulhad Chai');
  const sig = signTableCode('T07');

  const r1 = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      orderType: 'dine_in',
      tableCode: 'T07',
      tableSig: sig,
      customerName: 'Ananya Verma',
      customerPhone: '9811223344',
      paymentMethod: 'COUNTER',
      total: 1, // tamper attempt!
      items: [{ menuItemId: pav.id, quantity: 2, isJain: true, addonIds: ['extra_butter'] }],
    }),
  });
  assert.equal(r1.status, 201);
  const o1 = (await r1.json()).order;
  const expectedSub1 = (pav.price + 25) * 2;
  assert.equal(o1.total, expectedSub1 + Math.round(expectedSub1 * 0.05));

  // Round 2 on same table T07
  const r2 = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      orderType: 'dine_in',
      tableCode: 'T07',
      tableSig: sig,
      customerName: 'Ananya Verma',
      customerPhone: '9811223344',
      paymentMethod: 'UPI_TEST',
      items: [{ menuItemId: chai.id, quantity: 2 }],
    }),
  });
  assert.equal(r2.status, 201);
  const o2 = (await r2.json()).order;
  assert.equal(o1.billGroupId, o2.billGroupId, 'Both rounds must merge into one table bill');

  const bill = await (await fetch(`${baseUrl}/api/orders/table-bill/T07`)).json();
  assert.equal(bill.orders.length, 2);
  assert.equal(bill.combinedTotal, o1.total + o2.total);
});

test('5. Kitchen RBAC vs Owner RBAC & Sold-Out Sync', async () => {
  assert.equal((await fetch(`${baseUrl}/api/admin/stats`)).status, 401);
  assert.equal((await fetch(`${baseUrl}/api/orders/kds`)).status, 401);

  const kLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: KITCHEN_EMAIL, password: KITCHEN_PASSWORD }),
  });
  assert.equal(kLogin.status, 200);
  const kCookies = getCookies(kLogin);

  // Chef CAN access KDS & toggle sold-out, CANNOT access Admin stats
  const kdsRes = await fetch(`${baseUrl}/api/orders/kds`, { headers: { Cookie: kCookies } });
  assert.equal(kdsRes.status, 200);
  const kdsData = await kdsRes.json();
  assert.ok(kdsData.batchSummary.length >= 1);

  assert.equal((await fetch(`${baseUrl}/api/admin/stats`, { headers: { Cookie: kCookies } })).status, 403);

  const sold = await fetch(`${baseUrl}/api/menu/1/availability`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: kCookies },
    body: JSON.stringify({ isAvailable: false }),
  });
  assert.equal(sold.status, 200);
  assert.equal((await (await fetch(`${baseUrl}/api/menu`)).json()).items.length, 59);

  // Restore item
  await fetch(`${baseUrl}/api/menu/1/availability`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: kCookies },
    body: JSON.stringify({ isAvailable: true }),
  });

  // Owner login -> full access including signed QR codes & table settlement
  const aLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  assert.equal(aLogin.status, 200);
  const aCookies = getCookies(aLogin);

  assert.equal((await fetch(`${baseUrl}/api/admin/stats`, { headers: { Cookie: aCookies } })).status, 200);
  const tablesData = await (await fetch(`${baseUrl}/api/tables`, { headers: { Cookie: aCookies } })).json();
  assert.equal(tablesData.tables.length, 10);
  assert.ok(tablesData.tables[0].qrDataUrl.startsWith('data:image/png;base64,'));

  const settle = await fetch(`${baseUrl}/api/tables/T07/clear`, { method: 'POST', headers: { Cookie: aCookies } });
  assert.equal(settle.status, 200);

  const wh = await fetch(`${baseUrl}/api/admin/test-webhook`, { method: 'POST', headers: { Cookie: aCookies } });
  assert.equal(wh.status, 200);
});

test('6. Reservation & CSRF guard', async () => {
  const rv = await fetch(`${baseUrl}/api/reservations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      guestName: 'Rohan Malhotra',
      guestPhone: '9876501234',
      partySize: 4,
      reservationDate: '2026-12-31',
      timeSlot: '08:00 PM',
      occasion: 'Family Dinner',
    }),
  });
  assert.equal(rv.status, 201);
  assert.ok((await rv.json()).reservation.reservationCode.startsWith('RS-'));

  const csrf = await fetch(`${baseUrl}/api/reservations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil-site.example' },
    body: JSON.stringify({}),
  });
  assert.equal(csrf.status, 403);
});

test('7. Coupons, Google Review Funnel, Expenses, CSV export & Captain route', async () => {
  assert.equal((await fetch(`${baseUrl}/captain`)).status, 200);

  // Coupon validation
  const cp = await fetch(`${baseUrl}/api/coupons/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: 'WELCOME100', subtotal: 600 }),
  });
  assert.equal(cp.status, 200);
  assert.equal((await cp.json()).discount, 100);

  // Smart Google Review Funnel: 5 stars -> google, 2 stars -> private
  const g5 = await (await fetch(`${baseUrl}/api/feedback`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rating: 5, comment: 'Amazing food!' }),
  })).json();
  assert.equal(g5.routedTo, 'google');
  assert.ok(g5.googleReviewUrl);

  const g2 = await (await fetch(`${baseUrl}/api/feedback`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rating: 2, comment: 'Food was cold.' }),
  })).json();
  assert.equal(g2.routedTo, 'private');
  assert.equal(g2.googleReviewUrl, null);

  // Admin login -> Expenses + CSV export
  const aLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  const aCookies = getCookies(aLogin);

  const ex = await fetch(`${baseUrl}/api/expenses`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: aCookies },
    body: JSON.stringify({ title: 'Fresh Paneer', category: 'Ingredients', amount: 1200, paymentMode: 'Cash' }),
  });
  assert.equal(ex.status, 201);

  const csvRes = await fetch(`${baseUrl}/api/admin/export-csv`, { headers: { Cookie: aCookies } });
  assert.equal(csvRes.status, 200);
  assert.ok((await csvRes.text()).includes('Order Code'));
});

test('8. Idempotency-Key stops double-tap duplicate orders on slow 4G', async () => {
  const idem = 'test-double-tap-uuid-12345678';
  const payload = {
    orderType: 'takeaway',
    customerName: 'Kavita Rao',
    customerPhone: '9876511122',
    paymentMethod: 'COUNTER',
    idempotencyKey: idem,
    items: [{ menuItemId: 1, quantity: 1 }],
  };

  const first = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  assert.equal(first.status, 201);
  const o1 = (await first.json()).order;

  // Retry / impatient double-tap with same key
  const second = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idem }, body: JSON.stringify(payload),
  });
  assert.equal(second.status, 200);
  const body2 = await second.json();
  assert.equal(body2.duplicate, true);
  assert.equal(body2.order.orderCode, o1.orderCode);
});

test('9. Privacy-safe Combined & Public Table Bill expose ZERO names or phone numbers', async () => {
  const sig = signTableCode('T05');
  await fetch(`${baseUrl}/api/orders`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderType: 'dine_in', tableCode: 'T05', tableSig: sig, customerName: 'Secret Alice', customerPhone: '9876543211', paymentMethod: 'COUNTER', items: [{ menuItemId: 1, quantity: 1 }] }),
  });
  await fetch(`${baseUrl}/api/orders`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderType: 'dine_in', tableCode: 'T05', tableSig: sig, customerName: 'Secret Bob', customerPhone: '9876543222', paymentMethod: 'UPI_TEST', items: [{ menuItemId: 2, quantity: 1 }] }),
  });

  // Public table-bill must strip names & phones
  const pubRaw = await (await fetch(`${baseUrl}/api/orders/table-bill/T05`)).text();
  assert.ok(!pubRaw.includes('Secret Alice') && !pubRaw.includes('Secret Bob'));
  assert.ok(!pubRaw.includes('9876543211') && !pubRaw.includes('9876543222'));

  // Admin combined bill JSON (`bill`) must ALSO contain ZERO names or phones!
  const aLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  const aCookies = getCookies(aLogin);
  const cbData = await (await fetch(`${baseUrl}/api/tables/T05/combined-bill`, { headers: { Cookie: aCookies } })).json();
  const billJson = JSON.stringify(cbData.bill);
  assert.ok(!billJson.includes('Secret Alice') && !billJson.includes('Secret Bob'));
  assert.ok(!billJson.includes('9876543211') && !billJson.includes('9876543222'));
  assert.equal(cbData.bill.roundCount, 2);
  assert.equal(cbData.recipients.length, 2);

  // Trigger auto-send webhook endpoint
  const sendRes = await fetch(`${baseUrl}/api/tables/T05/send-combined-bill`, { method: 'POST', headers: { Cookie: aCookies } });
  assert.equal(sendRes.status, 200);
});

test('10. Razorpay Pay Link, HMAC payment.captured webhook & Owner Change Password', async () => {
  // Create unpaid order
  const orderRes = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      orderType: 'takeaway',
      customerName: 'Vikram Singh',
      customerPhone: '9876599900',
      paymentMethod: 'COUNTER',
      items: [{ menuItemId: 1, quantity: 1 }],
    }),
  });
  assert.equal(orderRes.status, 201);
  const { order } = await orderRes.json();
  assert.equal(order.paymentStatus, 'pending');

  // Unauthenticated Pay Link rejected
  const unauthPl = await fetch(`${baseUrl}/api/payments/payment-link`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderCode: order.orderCode }),
  });
  assert.equal(unauthPl.status, 401);

  // Admin login
  const aLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  const aCookies = getCookies(aLogin);

  // Admin gets fallback tracking/payment link when Razorpay keys are not configured
  const plRes = await fetch(`${baseUrl}/api/payments/payment-link`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: aCookies },
    body: JSON.stringify({ orderCode: order.orderCode }),
  });
  assert.equal(plRes.status, 200);
  const plBody = await plRes.json();
  assert.equal(plBody.configured, false);
  assert.ok(plBody.shortUrl.includes(order.orderCode));

  // Bad webhook signature rejected with 400
  const whPayload = JSON.stringify({
    event: 'payment_link.paid',
    payload: {
      payment: { entity: { id: 'pay_test_12345' } },
      payment_link: { entity: { reference_id: order.orderCode } },
    },
  });
  const badWh = await fetch(`${baseUrl}/api/payments/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': 'bad_sig' },
    body: whPayload,
  });
  assert.equal(badWh.status, 400);

  // Valid HMAC webhook marks order paid
  const validSig = crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(whPayload).digest('hex');
  const goodWh = await fetch(`${baseUrl}/api/payments/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': validSig },
    body: whPayload,
  });
  assert.equal(goodWh.status, 200);
  const tracked = await (await fetch(`${baseUrl}/api/orders/track/${order.orderCode}`)).json();
  assert.equal(tracked.order.paymentStatus, 'paid');

  // Change password: wrong current rejected, valid accepted, then restore
  const badPw = await fetch(`${baseUrl}/api/admin/change-password`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: aCookies },
    body: JSON.stringify({ currentPassword: 'WrongPassword1', newPassword: 'NewStrongPassword9!' }),
  });
  assert.equal(badPw.status, 401);

  const okPw = await fetch(`${baseUrl}/api/admin/change-password`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: aCookies },
    body: JSON.stringify({ currentPassword: ADMIN_PASSWORD, newPassword: 'NewStrongPassword9!' }),
  });
  assert.equal(okPw.status, 200);

  const oldLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  assert.equal(oldLogin.status, 401);

  const newLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: 'NewStrongPassword9!' }),
  });
  assert.equal(newLogin.status, 200);
  const newCookies = getCookies(newLogin);

  // Admin can toggle payment status via PATCH /api/orders/:id/payment
  const o2Res = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      orderType: 'takeaway', customerName: 'Test Guest', customerPhone: '9876500099',
      paymentMethod: 'COUNTER', items: [{ menuItemId: 1, quantity: 1 }],
    }),
  });
  const o2 = (await o2Res.json()).order;
  assert.equal((await fetch(`${baseUrl}/api/orders/${o2.id}/payment`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paymentStatus: 'paid' }),
  })).status, 401);
  const markRes = await fetch(`${baseUrl}/api/orders/${o2.id}/payment`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', Cookie: newCookies },
    body: JSON.stringify({ paymentStatus: 'paid' }),
  });
  assert.equal(markRes.status, 200);
  assert.equal((await markRes.json()).order.paymentStatus, 'paid');
});

test('11. PostgreSQL schema parity & SQL boolean/timestamp conversion', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { convertSql } = require('../server/db');
  const pgSchema = fs.readFileSync(path.join(__dirname, '..', 'server', 'db', 'schema.postgres.sql'), 'utf8');
  for (const tbl of ['users', 'refresh_tokens', 'restaurant_tables', 'menu_items', 'orders', 'order_items', 'reservations', 'webhook_logs', 'audit_logs', 'coupons', 'feedback', 'expenses']) {
    assert.ok(pgSchema.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), `Missing PG table: ${tbl}`);
  }
  for (const col of ['coupon_code', 'discount_inr', 'tip_inr', 'idempotency_key']) {
    assert.ok(pgSchema.includes(col), `Missing PG orders column: ${col}`);
  }
  const pgSql = convertSql("SELECT * FROM coupons WHERE is_active = 1 AND is_available = 0 AND updated_at < datetime('now') AND id = ?", true);
  assert.equal(pgSql, 'SELECT * FROM coupons WHERE is_active = TRUE AND is_available = FALSE AND updated_at < NOW() AND id = $1');
});

test('12. Reservation status updates, tracker phone masking & Zod v4 error validation', async () => {
  // Invalid Zod payload returns clean 400 JSON with message + details
  const badOrd = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderType: 'takeaway', customerName: 'A', customerPhone: '123', paymentMethod: 'COUNTER', items: [] }),
  });
  assert.equal(badOrd.status, 400);
  const badJson = await badOrd.json();
  assert.ok(badJson.error && Array.isArray(badJson.details) && badJson.details.length >= 1);

  // Valid reservation + admin status update
  const rv = await fetch(`${baseUrl}/api/reservations`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      guestName: 'Meera Kapoor', guestPhone: '9876543210', partySize: 6, tablesNeeded: 2,
      seatingPref: 'Courtyard', reservationDate: '2026-12-30', timeSlot: '07:30 PM',
    }),
  });
  assert.equal(rv.status, 201);
  const aLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: 'NewStrongPassword9!' }),
  });
  const aCookies = getCookies(aLogin);
  const list = (await (await fetch(`${baseUrl}/api/reservations`, { headers: { Cookie: aCookies } })).json()).reservations;
  const target = list.find((r) => r.guest_name === 'Meera Kapoor');
  assert.ok(target);
  const patch = await fetch(`${baseUrl}/api/reservations/${target.id}/status`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', Cookie: aCookies },
    body: JSON.stringify({ status: 'seated' }),
  });
  assert.equal(patch.status, 200);

  // Payment config exposes demoUpiEnabled flag
  const pc = await (await fetch(`${baseUrl}/api/payments/config`)).json();
  assert.equal(typeof pc.demoUpiEnabled, 'boolean');

  // Public tracker masks phone number
  const allOrders = (await (await fetch(`${baseUrl}/api/orders`, { headers: { Cookie: aCookies } })).json()).orders;
  const tracked = (await (await fetch(`${baseUrl}/api/orders/track/${allOrders[0].orderCode}`)).json()).order;
  assert.ok(tracked.customerPhone.includes('••••••'), 'Public tracker must mask phone number');
});

test('13. 60-second identical-order fingerprint guard stops duplicates even with NEW Idempotency-Key', async () => {
  const basePayload = {
    orderType: 'takeaway',
    customerName: 'Ayan Test',
    customerPhone: '9839290320',
    paymentMethod: 'COUNTER',
    items: [{ menuItemId: 9, quantity: 2 }],
  };
  // First click (key-1)
  const r1 = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...basePayload, idempotencyKey: 'first-tap-uuid-111111' }),
  });
  assert.equal(r1.status, 201);
  const o1 = (await r1.json()).order;

  // Second accidental click with a BRAND-NEW key (key-2) inside 60s -> blocked, returns original!
  const r2 = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...basePayload, idempotencyKey: 'second-tap-uuid-222222' }),
  });
  assert.equal(r2.status, 200);
  const b2 = await r2.json();
  assert.equal(b2.duplicate, true);
  assert.equal(b2.order.orderCode, o1.orderCode);

  // Different quantity (3 instead of 2) -> allowed as a distinct new order!
  const r3 = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...basePayload, idempotencyKey: 'different-qty-uuid-333333', items: [{ menuItemId: 9, quantity: 3 }] }),
  });
  assert.equal(r3.status, 201);
  const o3 = (await r3.json()).order;
  assert.notEqual(o3.orderCode, o1.orderCode);
});

test('14. Auto tiered discounts: 20% off on ₹1000+ and 25% off on ₹2000+ (best single offer wins)', async () => {
  const menu = (await (await fetch(`${baseUrl}/api/menu`)).json()).items;
  const thali = menu.find((m) => m.name === 'Rasika Royal Veg Thali'); // ₹395

  // 3 thalis = ₹1185 (>= ₹1000, < ₹2000) -> 20% off even if smaller WELCOME100 coupon passed!
  const r1000 = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      orderType: 'takeaway', customerName: 'Tier Guest 1', customerPhone: '9876540001',
      paymentMethod: 'COUNTER', couponCode: 'WELCOME100',
      items: [{ menuItemId: thali.id, quantity: 3 }],
    }),
  });
  assert.equal(r1000.status, 201);
  const o1 = (await r1000.json()).order;
  assert.equal(o1.couponCode, 'AUTO20');
  assert.equal(o1.discount, Math.round(thali.price * 3 * 0.20));

  // 6 thalis = ₹2370 (>= ₹2000) -> 25% off!
  const r2000 = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      orderType: 'takeaway', customerName: 'Tier Guest 2', customerPhone: '9876540002',
      paymentMethod: 'COUNTER',
      items: [{ menuItemId: thali.id, quantity: 6 }],
    }),
  });
  assert.equal(r2000.status, 201);
  const o2 = (await r2000.json()).order;
  assert.equal(o2.couponCode, 'AUTO25');
  assert.equal(o2.discount, Math.round(thali.price * 6 * 0.25));
});
