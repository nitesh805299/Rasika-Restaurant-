const clients = new Map();
let nextId = 1;

function subscribe(req, res, channel = 'all') {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  const id = nextId++;
  clients.set(id, { res, channel });
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, channel })}\n\n`);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      clients.delete(id);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    clients.delete(id);
  });
}

function broadcast(eventName, payload, targetChannels = ['all']) {
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const [id, client] of clients.entries()) {
    const match =
      client.channel === 'all' ||
      targetChannels.includes('all') ||
      targetChannels.includes(client.channel);
    if (!match) continue;
    try {
      client.res.write(frame);
    } catch {
      clients.delete(id);
    }
  }
}

module.exports = { subscribe, broadcast };
