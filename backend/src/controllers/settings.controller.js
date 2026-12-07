const db = require('../config/db');
const audit = require('../utils/audit');
const { validateSettings } = require('../services/settings.service');

exports.get = async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT key, value FROM settings ORDER BY key');
    res.json({ success: true, data: Object.fromEntries(rows.map(r => [r.key, r.value])) });
  } catch (e) { next(e); }
};

exports.update = async (req, res, next) => {
  try {
    const s = validateSettings(req.body);
    await db.withTransaction(async c => {
      for (const [k, v] of Object.entries(s))
        await c.query(
          `INSERT INTO settings (key, value, updated_by) VALUES ($1,$2::jsonb,$3)
           ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_by=EXCLUDED.updated_by, updated_at=now()`,
          [k, JSON.stringify(v), req.user.id]);
    });
    await audit(req, 'UPDATE', 'settings', null, { keys: Object.keys(s) });
    exports.get(req, res, next);
  } catch (e) { next(e); }
};
