const express = require('express');
const txRoutes = require('./routes/tx.routes');
const healthRoutes = require('./routes/health.routes');

const app = express();
app.use(express.json());

app.use('/', healthRoutes);
app.use('/tx', txRoutes);

module.exports = app;