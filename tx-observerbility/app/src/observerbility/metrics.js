const client = require('prom-client');

const register = new client.Registry();
client.collectDefaultMetrics({ register });

const txCounter = new client.Counter({
  name: 'transactions_total',
  help: 'Total number of processed transactions',
  labelNames: ['status'],
  registers: [register],
});

const txDuration = new client.Histogram({
  name: 'transaction_duration_seconds',
  help: 'Transaction processing duration in seconds',
  buckets: [0.05, 0.1, 0.3, 0.5, 1, 2, 5],
  registers: [register],
});

module.exports = {
  register,
  txCounter,
  txDuration,
};