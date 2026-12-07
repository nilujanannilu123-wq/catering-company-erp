const db = require('../config/db');
async function getSetting(key, fallback) {
  const { rows } = await db.query('SELECT value FROM settings WHERE key=$1', [key]);
  return rows[0] ? rows[0].value : fallback;
}
module.exports = { getSetting };
