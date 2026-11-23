const mysql = require('mysql2/promise');
const config = require('../config/env');

const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  waitForConnections: true,
  connectionLimit: 10,
});

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS transactions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      sender VARCHAR(64) NOT NULL,
      receiver VARCHAR(64) NOT NULL,
      amount DECIMAL(12, 2) NOT NULL,
      status VARCHAR(20) NOT NULL,
      latency_ms INT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

async function pingDb() {
  await pool.query('SELECT 1');
}

async function closeDb() {
  await pool.end();
}

module.exports = {
  pool,
  initDb,
  pingDb,
  closeDb,
};