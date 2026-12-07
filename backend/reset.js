const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
(async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const h = await bcrypt.hash('ChangeMe@123', 10);
  await pool.query('UPDATE users SET password_hash = $1 WHERE email = $2', [h, 'admin@caterpro.local']);
  console.log('PASSWORD RESET DONE');
  await pool.end();
})();