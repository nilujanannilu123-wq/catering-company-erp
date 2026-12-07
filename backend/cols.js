const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
(async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const hash = await bcrypt.hash('ChangeMe@123', 10);
  await pool.query(`INSERT INTO users (name, email, password_hash, role_id, is_active) VALUES ('Admin','admin@caterpro.local',$1,'admin',true) ON CONFLICT (email) DO UPDATE SET password_hash=EXCLUDED.password_hash`, [hash]);
  console.log('USER CREATED');
  await pool.end();
})();