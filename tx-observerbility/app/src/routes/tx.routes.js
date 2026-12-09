const express = require('express');
const {
  createTransaction,
  listTransactions,
} = require('../services/tx.services');

const router = express.Router();

//POST /tx
//Mounting this router at /tx means router.post('/') becomes POST /tx.
router.post('/', async (req, res) => {
  try {
    const result = await createTransaction({
      from: req.body.from,
      to: req.body.to,
      amount: req.body.amount,
      query: req.query,
    });

    return res.status(result.httpStatus).json(result.body);
  } catch (error) {
    return res.status(500).json({
      status: 'FAILED',
      error: 'Unexpected API error',
    });
  }
});

//GET /tx
router.get('/', async (req, res) => {
  try {
    const transactions = await listTransactions(req.query.limit);
    return res.json(transactions);
  } catch (error) {
    return res.status(500).json({
      status: 'FAILED',
      error: 'Unable to retrieve transactions',
    });
  }
});

module.exports = router;