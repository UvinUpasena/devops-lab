const fs = require('fs');
const { pool } = require('../db/pool');
const { txCounter, txDuration } = require('../observability/metrics');
const config = require('../config/env');

async function createTransaction({ from = 'acc_sender', to = 'acc_receiver', amount = 100, query = {} }) {
  const endTimer = txDuration.startTimer();

  const forceFail = fs.existsSync(config.chaos.failFlagFile) || query.fail === 'true';
  const slowMode = fs.existsSync(config.chaos.slowFlagFile) || query.slow === 'true';

  const delayMs = slowMode
    ? config.chaos.slowDelayMs
    : Math.floor(Math.random() * 200) + 50;

  await new Promise((resolve) => setTimeout(resolve, delayMs));

  const isFailed = forceFail || Math.random() < config.chaos.randomErrorRate;
  const status = isFailed ? 'FAILED' : 'COMPLETED';
  const metricStatus = isFailed ? 'failed' : 'completed';

  try {
    await pool.query(
      'INSERT INTO transactions (sender, receiver, amount, status, latency_ms) VALUES (?, ?, ?, ?, ?)',
      [from, to, amount, status, delayMs]
    );
  } catch (err) {
    txCounter.inc({ status: 'failed' });
    endTimer();
    console.error(`[DB_ERROR] Failed to persist transaction: ${err.message}`);
    return {
      httpStatus: 500,
      body: { status: 'FAILED', error: 'Database write error' },
    };
  }

  txCounter.inc({ status: metricStatus });
  endTimer();

  if (isFailed) {
    console.error(`[TX_FAILED] ${from} -> ${to} (${amount}) in ${delayMs}ms`);
    return {
      httpStatus: 500,
      body: { status: 'FAILED', error: 'Simulated transaction failure', latency_ms: delayMs },
    };
  }

  console.log(`[TX_OK] ${from} -> ${to} (${amount}) in ${delayMs}ms`);
  return {
    httpStatus: 201,
    body: { status: 'COMPLETED', latency_ms: delayMs },
  };
}

async function listTransactions(limit = 20) {
  const [rows] = await pool.query(
    'SELECT id, sender, receiver, amount, status, latency_ms, created_at FROM transactions ORDER BY id DESC LIMIT ?',
    [Number(limit)]
  );
  return rows;
}

module.exports = {
  createTransaction,
  listTransactions,
};