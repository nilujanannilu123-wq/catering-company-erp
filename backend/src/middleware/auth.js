const jwt = require('jsonwebtoken');
const env = require('../config/env');
const db = require('../config/db');
const HttpError = require('../utils/httpError');

async function authenticate(req, res, next) {
  try {
    const token = req.cookies?.token ||
      (req.headers.authorization || '').replace(/^Bearer /, '');
    if (!token) throw new HttpError(401, 'Authentication required');

    let payload;
    try { payload = jwt.verify(token, env.jwtSecret); }
    catch { throw new HttpError(401, 'Invalid or expired token'); }

    // Re-check the DB so disabled users / changed roles take effect immediately.
    const { rows } = await db.query(
      `SELECT u.id, u.name, u.email, u.branch_id, r.name AS role
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.id = $1 AND u.is_active = true`, [payload.sub]);
    if (!rows[0]) throw new HttpError(401, 'User no longer active');
    req.user = rows[0];
    next();
  } catch (e) { next(e); }
}

// Admin always passes. Usage: authorize('Manager', 'Accountant')
const authorize = (...roles) => (req, res, next) => {
  if (!req.user) return next(new HttpError(401, 'Authentication required'));
  if (req.user.role === 'Admin' || roles.includes(req.user.role)) return next();
  next(new HttpError(403, 'You do not have permission for this action'));
};

module.exports = { authenticate, authorize };
