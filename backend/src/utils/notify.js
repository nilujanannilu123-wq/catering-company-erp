const db = require('../config/db');

// Notifications must never break the main operation, so errors are only logged.
async function toUser(userId, title, message, link = null) {
  try {
    if (!userId) return;
    await db.query('INSERT INTO notifications (user_id, title, message, link) VALUES ($1,$2,$3,$4)',
      [userId, title, message, link]);
  } catch (e) { console.error('Notify failed:', e.message); }
}

// Admin always gets a copy. excludeUserId = the person who did the action.
async function toRoles(roles, title, message, link = null, excludeUserId = null) {
  try {
    await db.query(
      `INSERT INTO notifications (user_id, title, message, link)
       SELECT u.id, $2, $3, $4 FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.is_active AND r.name = ANY($1) AND ($5::int IS NULL OR u.id <> $5)`,
      [[...roles, 'Admin'], title, message, link, excludeUserId]);
  } catch (e) { console.error('Notify failed:', e.message); }
}
module.exports = { toUser, toRoles };
