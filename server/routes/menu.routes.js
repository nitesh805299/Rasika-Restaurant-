const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const multer = require('multer');
const { z } = require('zod');
const { db, dbBool } = require('../db');
const { requireAdmin, requireKitchenOrAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { broadcast } = require('../realtime');
const { logAudit } = require('../utils/audit');
const { escapeLike } = require('../utils/security');

const router = express.Router();
const UPLOAD_DIR = path.resolve(process.cwd(), 'public', 'images', 'uploads');
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype)) {
      const e = new Error('Only PNG, JPEG, or WEBP images allowed.');
      e.status = 400;
      return cb(e);
    }
    cb(null, true);
  },
});
function detectExt(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return '.png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return '.webp';
  return null;
}

// Admin: Safe Magic-Byte Image Upload for dishes
router.post('/upload-image', requireAdmin, upload.single('image'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Select an image file.' });
    const ext = detectExt(req.file.buffer);
    if (!ext) return res.status(400).json({ error: 'Invalid image file signature.' });
    if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    const name = `dish-${crypto.randomUUID()}${ext}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, name), req.file.buffer);
    await logAudit({ req, action: 'UPLOAD_DISH_IMAGE', entity: 'menu_image', entityId: name });
    return res.status(201).json({ imageUrl: `/images/uploads/${name}` });
  } catch (err) { return next(err); }
});

const CATEGORIES = [
  'Delhi Chaat',
  'Fast Food',
  'Tandoor Starters',
  'Main Course',
  'Indian Breads',
  'Biryani & Rice',
  'Royal Thalis',
  'Mithai & Desserts',
  'Drinks',
];

const STATIONS = ['Tandoor', 'Kitchen', 'Chaat', 'Fast Food', 'Drinks'];

function fmt(row) {
  let modifiers = [];
  try {
    modifiers = JSON.parse(row.modifiers_json || '[]');
    if (!Array.isArray(modifiers)) modifiers = [];
  } catch { modifiers = []; }
  return {
    id: Number(row.id),
    slug: row.slug,
    name: row.name,
    category: row.category,
    station: row.station,
    jainAvailable: Boolean(row.jain_available),
    isBestseller: Boolean(row.is_bestseller),
    isSpicy: Boolean(row.is_spicy),
    price: Number(row.price_inr),
    desc: row.description,
    img: row.image_url,
    prepMinutes: Number(row.prep_minutes),
    modifiers,
    isAvailable: Boolean(row.is_available),
  };
}

// Public menu endpoint (supports category, search, jain, bestseller, includeUnavailable for admin)
router.get('/', async (req, res, next) => {
  try {
    const cond = [];
    const params = [];
    if (req.query.includeAll !== '1') cond.push('is_available = 1');

    const cat = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    if (cat && cat !== 'All') { cond.push('category = ?'); params.push(cat); }
    if (req.query.jain === '1') cond.push('jain_available = 1');
    if (req.query.bestseller === '1') cond.push('is_bestseller = 1');

    const q = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    if (q) {
      const p = `%${escapeLike(q)}%`;
      cond.push("(LOWER(name) LIKE ? ESCAPE '\\' OR LOWER(category) LIKE ? ESCAPE '\\' OR LOWER(description) LIKE ? ESCAPE '\\')");
      params.push(p, p, p);
    }

    const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
    const rows = await db.all(`SELECT * FROM menu_items ${where} ORDER BY id ASC`, params);
    return res.json({ items: rows.map(fmt), categories: CATEGORIES, stations: STATIONS });
  } catch (err) {
    return next(err);
  }
});

// 1-Tap Sold-Out Toggle (Kitchen OR Admin) — broadcasts live to every open Table QR!
router.patch('/:id/availability', requireKitchenOrAdmin, validate(z.object({ isAvailable: z.boolean() })), async (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    const existing = await db.get('SELECT id, name FROM menu_items WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ error: 'Dish not found.' });
    await db.run("UPDATE menu_items SET is_available = ?, updated_at = datetime('now') WHERE id = ?", [dbBool(req.body.isAvailable), id]);
    broadcast('menu.updated', { id, isAvailable: req.body.isAvailable }, ['all']);
    await logAudit({ req, action: req.body.isAvailable ? 'ITEM_MARKED_AVAILABLE' : 'ITEM_MARKED_SOLD_OUT', entity: 'menu_item', entityId: id, metadata: { name: existing.name } });
    return res.json({ ok: true, id, isAvailable: req.body.isAvailable });
  } catch (err) {
    return next(err);
  }
});

const itemSchema = z.object({
  name: z.string().trim().min(2).max(90),
  category: z.enum(CATEGORIES),
  station: z.enum(STATIONS),
  price: z.coerce.number().int().min(10).max(50000),
  desc: z.string().trim().min(5).max(400),
  img: z.string().trim().refine((u) => /^\/images\/[a-zA-Z0-9/._-]+$/.test(u) && !u.includes('..'), 'Use a valid local /images/ path').optional(),
  jainAvailable: z.boolean().optional(),
  isBestseller: z.boolean().optional(),
  isSpicy: z.boolean().optional(),
  prepMinutes: z.coerce.number().int().min(1).max(90).optional(),
});

router.post('/', requireAdmin, validate(itemSchema), async (req, res, next) => {
  try {
    const d = req.body;
    const slug = `${d.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}-${crypto.randomBytes(3).toString('hex')}`;
    const info = await db.run(
      `INSERT INTO menu_items (slug, name, category, station, jain_available, is_bestseller, is_spicy, price_inr, description, image_url, prep_minutes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [slug, d.name, d.category, d.station, dbBool(d.jainAvailable), dbBool(d.isBestseller), dbBool(d.isSpicy), d.price, d.desc, d.img || '/images/hero-feast.jpg', d.prepMinutes || 12]
    );
    const created = await db.get('SELECT * FROM menu_items WHERE id = ?', [info.lastInsertRowid]);
    broadcast('menu.updated', { id: info.lastInsertRowid, created: true }, ['all']);
    await logAudit({ req, action: 'CREATE_MENU_ITEM', entity: 'menu_item', entityId: info.lastInsertRowid, metadata: { name: d.name, price: d.price } });
    return res.status(201).json({ item: fmt(created) });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id', requireAdmin, validate(itemSchema.partial()), async (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    const ex = await db.get('SELECT * FROM menu_items WHERE id = ?', [id]);
    if (!ex) return res.status(404).json({ error: 'Dish not found.' });
    const d = req.body;
    await db.run(
      `UPDATE menu_items SET name=?, category=?, station=?, price_inr=?, description=?, image_url=?, jain_available=?, is_bestseller=?, is_spicy=?, prep_minutes=?, updated_at=datetime('now') WHERE id=?`,
      [
        d.name ?? ex.name,
        d.category ?? ex.category,
        d.station ?? ex.station,
        d.price ?? ex.price_inr,
        d.desc ?? ex.description,
        d.img ?? ex.image_url,
        d.jainAvailable !== undefined ? dbBool(d.jainAvailable) : ex.jain_available,
        d.isBestseller !== undefined ? dbBool(d.isBestseller) : ex.is_bestseller,
        d.isSpicy !== undefined ? dbBool(d.isSpicy) : ex.is_spicy,
        d.prepMinutes ?? ex.prep_minutes,
        id,
      ]
    );
    const updated = await db.get('SELECT * FROM menu_items WHERE id = ?', [id]);
    broadcast('menu.updated', { id }, ['all']);
    await logAudit({ req, action: 'UPDATE_MENU_ITEM', entity: 'menu_item', entityId: id, metadata: d });
    return res.json({ item: fmt(updated) });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    const ex = await db.get('SELECT id, name FROM menu_items WHERE id = ?', [id]);
    if (!ex) return res.status(404).json({ error: 'Dish not found.' });
    await db.run('DELETE FROM menu_items WHERE id = ?', [id]);
    broadcast('menu.updated', { id, deleted: true }, ['all']);
    await logAudit({ req, action: 'DELETE_MENU_ITEM', entity: 'menu_item', entityId: id, metadata: { name: ex.name } });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
