const { db } = require('../db');

async function logAudit({ req, user, action, entity = null, entityId = null, metadata = null }) {
  try {
    await db.run(
      `INSERT INTO audit_logs (actor_user_id, actor_email, action, entity, entity_id, metadata_json, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        user?.id ?? req?.user?.id ?? null,
        user?.email ?? req?.user?.email ?? null,
        String(action),
        entity ? String(entity) : null,
        entityId !== null && entityId !== undefined ? String(entityId) : null,
        metadata ? JSON.stringify(metadata) : null,
        req?.ip || req?.socket?.remoteAddress || null,
      ]
    );
  } catch (err) {
    console.error('[AUDIT]', err.message);
  }
}

module.exports = { logAudit };
