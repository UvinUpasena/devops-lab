const app = require('./app');
const config = require('./config/env');
const { initDb, closeDb } = require('./db/pool');
/*
async function shutdown(signal) {
  console.log(`[SHUTDOWN] Received ${signal}, closing MySQL pool...`);
  await closeDb();
  process.exit(0);
}
*/
// in above shutdown function, it should also stop the http server gracefully, 
// but rn it closes the db pool while request is still being processed, which can lead to errors.
// so below It stops accepting new requests, lets current ones finish, then closes the pool. 

let server;

async function shutdown(signal) {
  console.log(`[SHUTDOWN] Received ${signal}, stopping server...`);
  server.close(async () => {
    await closeDb();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref(); // force exit after 10s
}

// inside the startup block:
server = app.listen(config.port, () => { ... });

process.on('SIGINT', () => shutdown('SIGINT'));

(async () => {
  try {
    await initDb();
    server = app.listen(config.port, () => {
      console.log(`Transaction Relay API listening on port ${config.port}`);
    });
  } catch (err) {
    console.error(`[STARTUP_ERROR] ${err.message}`);
    process.exit(1);
  }
})();