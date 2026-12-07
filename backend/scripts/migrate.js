const fs = require('fs');
const path = require('path');
const { pool, withTransaction } = require('../src/config/db');

(async () => {
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  const dir = path.join(__dirname, '../migrations');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
  const done = new Set((await pool.query('SELECT name FROM schema_migrations')).rows.map(r => r.name));

  for (const f of files) {
    if (done.has(f)) continue;
    await withTransaction(async c => {
      await c.query(fs.readFileSync(path.join(dir, f), 'utf8'));
      await c.query('INSERT INTO schema_migrations(name) VALUES ($1)', [f]);
    });
    console.log('Applied', f);
  }
  console.log('Migrations up to date');
  await pool.end();
})().catch(e => { console.error('Migration failed:', e.message); process.exit(1); });
