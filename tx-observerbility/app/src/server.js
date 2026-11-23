const app = require('./app');
const config = require('./config/env');
const { initDb, closeDb } = require('./db/pool');

async function shutdown(signal) {
  console.log(`[SHUTDOWN] Received ${signal}, closing MySQL pool...`);
  await closeDb();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

(async () => {
  try {
    await initDb();
    app.listen(config.port, () => {
      console.log(`Transaction Relay API listening on port ${config.port}`);
    });
  } catch (err) {
    console.error(`[STARTUP_ERROR] ${err.message}`);
    process.exit(1);
  }
})();