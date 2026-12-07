const bcrypt = require('bcryptjs');
require('../src/config/env');
const { pool } = require('../src/config/db');

const roles = [
  ['Admin', 'Full access'], ['Manager', 'Branch / operations manager'],
  ['HR', 'HR and payroll'], ['Accountant', 'Accounts and finance'],
  ['Sales', 'Customers and orders'], ['Kitchen', 'Kitchen operations'],
  ['Storekeeper', 'Inventory and purchases'],
];

(async () => {
  for (const [name, description] of roles)
    await pool.query(`INSERT INTO roles(name, description) VALUES ($1,$2) ON CONFLICT (name) DO NOTHING`, [name, description]);

  await pool.query(`INSERT INTO branches(code, name) VALUES ('HQ','Head Office') ON CONFLICT (code) DO NOTHING`);

  const email = (process.env.SEED_ADMIN_EMAIL || 'admin@caterpro.local').toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!password) throw new Error('Set SEED_ADMIN_PASSWORD in .env');
  const hash = await bcrypt.hash(password, 12);
  await pool.query(
    `INSERT INTO users(name, email, password_hash, role_id, branch_id)
     VALUES ('System Admin', $1, $2,
       (SELECT id FROM roles WHERE name='Admin'), (SELECT id FROM branches WHERE code='HQ'))
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash `, [email, hash]);
  console.log('Seed complete. Admin:', email);
  await pool.end();
})().catch(e => { console.error('Seed failed:', e.message); process.exit(1); });
