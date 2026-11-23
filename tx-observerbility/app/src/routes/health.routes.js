const express = require('express');
const { pingDb } = require('../db/pool');
const { register } = require('../observability/metrics');

const router = express.Router();

router.get('/health', async (req, res) => {
  try {
    await pingDb();
    return res.json({ status: 'UP', db: 'CONNECTED' });
  } catch (err) {
    return res.status(500).json({ status: 'DEGRADED', db: 'DISCONNECTED' });
  }
});

router.get('/metrics', async (req, res) => {
  res.set('Content-Type', register.contentType);
  return res.end(await register.metrics());
});

module.exports = router;