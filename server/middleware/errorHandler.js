const { IS_PROD } = require('../config/env');

function notFoundHandler(req, res) {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'API route not found.' });
  return res.status(404).send('Page not found');
}

function errorHandler(err, _req, res, _next) {
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON payload.' });
  const status = err && Number.isInteger(err.status) ? err.status : 500;
  if (!IS_PROD && status >= 500) console.error('[SERVER_ERROR]', err);
  return res.status(status).json({ error: status >= 500 && IS_PROD ? 'Unexpected server error.' : err.message || 'Server error' });
}

module.exports = { notFoundHandler, errorHandler };
