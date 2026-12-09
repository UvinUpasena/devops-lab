module.exports = {
    port: Number(process.env.PORT || 5000),
    db: {
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER || 'tx_user',
      password: process.env.DB_PASSWORD || 'tx_pass',
      database: process.env.DB_NAME || 'tx_db',
    },
    chaos: {
      failFlagFile: '/tmp/fail_mode',
      slowFlagFile: '/tmp/slow_mode',
      randomErrorRate: Number(process.env.RANDOM_ERROR_RATE || 0.05),
      slowDelayMs: Number(process.env.SLOW_DELAY_MS || 2500),
    },
  };

