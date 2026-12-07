const db = require('../config/db');

// Never throws: an audit failure must not break the main operation.
async function audit(req, action, entity, entityId, details = {}) {
  try {
    await db.query(
      `INSERT INTO audit_logs (user_id, action, entity, entity_id, details, ip)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [req.user?.id || null, action, entity, entityId ? String(entityId) : null, details, req.ip]
    );
  } catch (e) {
    console.error('Audit log failed:', e.message);
  }
}
module.exports = audit;
