const fs = require('node:fs');
const path = require('node:path');
const { DATABASE_URL, SQLITE_PATH } = require('../config/env');

const USE_POSTGRES = /^postgres(ql)?:\/\//i.test(DATABASE_URL);
let sqliteDb = null;
let pgPool = null;

function dbBool(v) {
  return USE_POSTGRES ? Boolean(v) : (v ? 1 : 0);
}

function convertSql(sql, forcePg = false) {
  if (!USE_POSTGRES && !forcePg) return sql;
  let i = 0;
  return sql
    .replace(/\?/g, () => `$${++i}`)
    .replace(/datetime\('now'\)/gi, 'NOW()')
    .replace(/\b(is_available|is_active|jain_available|is_bestseller|is_spicy|is_jain|geo_verified)\s*=\s*1\b/gi, '$1 = TRUE')
    .replace(/\b(is_available|is_active|jain_available|is_bestseller|is_spicy|is_jain|geo_verified)\s*=\s*0\b/gi, '$1 = FALSE');
}

function plain(row) {
  if (!row) return null;
  const out = {};
  for (const [k, v] of Object.entries(row)) out[k] = v;
  return out;
}

async function initDatabase() {
  if (USE_POSTGRES) {
    const { Pool } = require('pg');
    pgPool = new Pool({
      connectionString: DATABASE_URL,
      ssl: process.env.PG_SSL === 'false' ? false : { rejectUnauthorized: false },
      max: 10,
    });
    const schema = fs.readFileSync(path.join(__dirname, 'schema.postgres.sql'), 'utf8');
    await pgPool.query(schema);
    return { driver: 'postgresql' };
  }

  const { DatabaseSync } = require('node:sqlite');
  if (SQLITE_PATH !== ':memory:') {
    const dir = path.dirname(SQLITE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
  sqliteDb = new DatabaseSync(SQLITE_PATH);
  sqliteDb.exec('PRAGMA foreign_keys = ON;');
  if (SQLITE_PATH !== ':memory:') {
    sqliteDb.exec('PRAGMA journal_mode = WAL;');
    sqliteDb.exec('PRAGMA busy_timeout = 5000;');
  }
  sqliteDb.exec(fs.readFileSync(path.join(__dirname, 'schema.sqlite.sql'), 'utf8'));
  // Safe idempotent column migrations so existing orders are preserved!
  const cols = sqliteDb.prepare('PRAGMA table_info(orders)').all().map((c) => c.name);
  if (!cols.includes('coupon_code')) sqliteDb.exec('ALTER TABLE orders ADD COLUMN coupon_code TEXT;');
  if (!cols.includes('discount_inr')) sqliteDb.exec('ALTER TABLE orders ADD COLUMN discount_inr INTEGER NOT NULL DEFAULT 0;');
  if (!cols.includes('tip_inr')) sqliteDb.exec('ALTER TABLE orders ADD COLUMN tip_inr INTEGER NOT NULL DEFAULT 0;');
  if (!cols.includes('idempotency_key')) {
    sqliteDb.exec('ALTER TABLE orders ADD COLUMN idempotency_key TEXT;');
    sqliteDb.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency ON orders(idempotency_key) WHERE idempotency_key IS NOT NULL;');
  }
  const rCols = sqliteDb.prepare('PRAGMA table_info(reservations)').all().map((c) => c.name);
  if (!rCols.includes('tables_needed')) sqliteDb.exec('ALTER TABLE reservations ADD COLUMN tables_needed INTEGER NOT NULL DEFAULT 1;');
  if (!rCols.includes('seating_pref')) sqliteDb.exec('ALTER TABLE reservations ADD COLUMN seating_pref TEXT;');
  return { driver: 'sqlite', path: SQLITE_PATH };
}

function makeRunner(client) {
  return {
    async all(sql, params = []) {
      if (USE_POSTGRES) return (await client.query(convertSql(sql), params)).rows.map(plain);
      return sqliteDb.prepare(sql).all(...params).map(plain);
    },
    async get(sql, params = []) {
      if (USE_POSTGRES) {
        const r = await client.query(convertSql(sql), params);
        return r.rows[0] ? plain(r.rows[0]) : null;
      }
      const r = sqliteDb.prepare(sql).get(...params);
      return r ? plain(r) : null;
    },
    async run(sql, params = []) {
      if (USE_POSTGRES) {
        let s = convertSql(sql);
        const isInsert = /^\s*INSERT\s+/i.test(s) && !/RETURNING\s+/i.test(s);
        if (isInsert) s = `${s.replace(/;\s*$/, '')} RETURNING id`;
        const r = await client.query(s, params);
        return { changes: r.rowCount || 0, lastInsertRowid: isInsert && r.rows[0] ? Number(r.rows[0].id) : null };
      }
      const info = sqliteDb.prepare(sql).run(...params);
      return { changes: Number(info.changes || 0), lastInsertRowid: info.lastInsertRowid !== undefined ? Number(info.lastInsertRowid) : null };
    },
  };
}

const db = {
  driver: USE_POSTGRES ? 'postgresql' : 'sqlite',
  all: (sql, p = []) => makeRunner(pgPool).all(sql, p),
  get: (sql, p = []) => makeRunner(pgPool).get(sql, p),
  run: (sql, p = []) => makeRunner(pgPool).run(sql, p),
  async withTransaction(fn) {
    if (USE_POSTGRES) {
      const client = await pgPool.connect();
      try {
        await client.query('BEGIN');
        const out = await fn(makeRunner(client));
        await client.query('COMMIT');
        return out;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }
    sqliteDb.exec('BEGIN IMMEDIATE');
    try {
      const out = await fn(makeRunner(null));
      sqliteDb.exec('COMMIT');
      return out;
    } catch (err) {
      sqliteDb.exec('ROLLBACK');
      throw err;
    }
  },
  async close() {
    if (USE_POSTGRES && pgPool) { await pgPool.end(); pgPool = null; }
    if (sqliteDb) { sqliteDb.close(); sqliteDb = null; }
  },
};

module.exports = { initDatabase, db, USE_POSTGRES, dbBool, convertSql };
