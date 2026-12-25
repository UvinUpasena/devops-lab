const app = require('./app');
const config = require('./config/env');
const { initDb, closeDb } = require('./db/pool');
let server;
let initializationPromise;
let shutdownPromise;
let shutdownRequested = false;

async function shutdown(signal) {
  if (shutdownPromise) return shutdownPromise;

  shutdownRequested = true;
  console.log(`[SHUTDOWN] Received ${signal}, stopping server...`);

  const forceExitTimer = setTimeout(() => process.exit(1), 10000);
  forceExitTimer.unref();

  shutdownPromise = (async () => {
    try {
      if (initializationPromise) {
        await initializationPromise.catch(() => {});
      }

      if (server?.listening) {
        await new Promise((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        });
      }

      await closeDb();
      clearTimeout(forceExitTimer);
      console.log('[SHUTDOWN] Server and database pool closed.');
      process.exit(0);
    } catch (error) {
      clearTimeout(forceExitTimer);
      console.error(`[SHUTDOWN_ERROR] ${error.message}`);
      process.exit(1);
    }
  })();

  return shutdownPromise;
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

async function startServer() {
  try {
    initializationPromise = initDb();
    await initializationPromise;

    if (shutdownRequested) return;

    await new Promise((resolve, reject) => {
      server = app.listen(config.port, resolve);
      server.once('error', reject);
    });

    console.log(`Transaction Relay API listening on port ${config.port}`);
  } catch (err) {
    if (shutdownRequested) return;

    console.error(`[STARTUP_ERROR] ${err.message}`);
    try {
      await closeDb();
    } catch (closeError) {
      console.error(`[DB_CLOSE_ERROR] ${closeError.message}`);
    }
    process.exit(1);
  }
}

void startServer();