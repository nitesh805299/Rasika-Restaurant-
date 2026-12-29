const { PORT, RESTAURANT_NAME, ADMIN_EMAIL, KITCHEN_EMAIL } = require('./config/env');
const { initDatabase, db } = require('./db');
const { seedDatabase } = require('./db/seed');
const { createApp } = require('./app');

async function start() {
  const info = await initDatabase();
  await seedDatabase();

  const app = createApp();
  const server = app.listen(PORT, () => {
    console.log('');
    console.log('==============================================================');
    console.log(`  ${RESTAURANT_NAME} — Pure Veg Restaurant`);
    console.log(`  Customer Site : http://localhost:${PORT}/`);
    console.log(`  QR Menu       : http://localhost:${PORT}/order`);
    console.log(`  Pickup TV     : http://localhost:${PORT}/display`);
    console.log(`  Staff Login   : http://localhost:${PORT}/staff-login`);
    console.log(`  Admin Portal  : http://localhost:${PORT}/admin  (${ADMIN_EMAIL})`);
    console.log(`  Kitchen KDS   : http://localhost:${PORT}/kitchen (${KITCHEN_EMAIL})`);
    console.log(`  Database      : ${info.driver}${info.path ? ` (${info.path})` : ''}`);
    console.log('==============================================================');
    console.log('');
  });

  const stop = () => server.close(async () => { await db.close(); process.exit(0); });
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

start().catch((err) => {
  console.error('Failed to start Rasika server:', err);
  process.exit(1);
});
