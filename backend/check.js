const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
(async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const r = await pool.query('SELECT id, email, password_hash FROM users');
  console.log('USERS:', r.rows.length);
  for (const u of r.rows) {
    console.log(u.id, u.email, 'hash_len:', u.password_hash ? u.password_hash.length : 'NULL');
    console.log('MATCH ChangeMe@123?', await bcrypt.compare('ChangeMe@123', u.password_hash || ''));
  }
  await pool.end();
})();