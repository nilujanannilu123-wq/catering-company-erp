const env = require('./src/config/env');
const app = require('./app');
const { pool } = require('./src/config/db');

pool.query('SELECT 1')
  .then(() => app.listen(env.port, () => console.log(`API running on http://localhost:${env.port}`)))
  .catch(err => { console.error('Database connection failed:', err.message); process.exit(1); });
