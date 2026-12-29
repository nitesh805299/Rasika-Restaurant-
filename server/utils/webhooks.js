const crypto = require('node:crypto');
const { N8N_WEBHOOK_URL, N8N_WEBHOOK_SECRET } = require('../config/env');
const { db } = require('../db');

async function emitWebhook(eventType, payload) {
  const bodyJson = JSON.stringify({ event: eventType, timestamp: new Date().toISOString(), data: payload });

  if (!N8N_WEBHOOK_URL) {
    await db.run(
      `INSERT INTO webhook_logs (event_type, target_url, status, response_code, payload_json, error_message)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [eventType, 'n8n (add N8N_WEBHOOK_URL in .env)', 'queued_local', 200, bodyJson, null]
    );
    return { delivered: false, mode: 'queued_local' };
  }

  const headers = { 'Content-Type': 'application/json' };
  if (N8N_WEBHOOK_SECRET) {
    headers['X-Rasika-Signature'] = crypto.createHmac('sha256', N8N_WEBHOOK_SECRET).update(bodyJson).digest('hex');
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(N8N_WEBHOOK_URL, { method: 'POST', headers, body: bodyJson, signal: controller.signal });
    clearTimeout(timer);
    await db.run(
      `INSERT INTO webhook_logs (event_type, target_url, status, response_code, payload_json, error_message)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [eventType, N8N_WEBHOOK_URL, res.ok ? 'delivered' : 'failed', res.status, bodyJson, res.ok ? null : `HTTP ${res.status}`]
    );
    return { delivered: res.ok, status: res.status };
  } catch (err) {
    await db.run(
      `INSERT INTO webhook_logs (event_type, target_url, status, response_code, payload_json, error_message)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [eventType, N8N_WEBHOOK_URL, 'failed', 0, bodyJson, err.message]
    );
    return { delivered: false, error: err.message };
  }
}

module.exports = { emitWebhook };
