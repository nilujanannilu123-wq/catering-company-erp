const bcrypt = require('bcryptjs');
const db = require('../config/db');
const HttpError = require('../utils/httpError');
const audit = require('../utils/audit');
const { pageParams } = require('../utils/pagination');

const SELECT = `SELECT u.id, u.name, u.email, u.is_active, u.last_login, u.created_at, u.branch_id,
  r.name AS role, b.name AS branch FROM users u JOIN roles r ON r.id = u.role_id
  LEFT JOIN branches b ON b.id = u.branch_id`;

async function roleId(c, name) {
  const r = await c.query('SELECT id FROM roles WHERE name=$1', [name]);
  if (!r.rows[0]) throw new HttpError(400, `Unknown role: ${name}`);
  return r.rows[0].id;
}

// The system must always keep at least one active Admin.
async function assertNotLastAdmin(c, userId) {
  const r = await c.query(
    `SELECT COUNT(*)::int n FROM users u JOIN roles r ON r.id=u.role_id
     WHERE r.name='Admin' AND u.is_active AND u.id <> $1`, [userId]);
  if (r.rows[0].n === 0) throw new HttpError(400, 'You cannot remove the last active Admin');
}

exports.listRoles = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT r.*, (SELECT COUNT(*)::int FROM users u WHERE u.role_id=r.id AND u.is_active) AS active_users
       FROM roles r ORDER BY r.id`);
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
};

exports.list = async (req, res, next) => {
  try {
    const { page, limit, offset } = pageParams(req.query, [], 'name');
    const where = []; const params = [];
    if (req.query.q) { params.push(`%${req.query.q}%`); where.push(`(u.name ILIKE $1 OR u.email ILIKE $1)`); }
    if (req.query.role) { params.push(req.query.role); where.push(`r.name = $${params.length}`); }
    if (req.query.active === 'true' || req.query.active === 'false') {
      params.push(req.query.active === 'true'); where.push(`u.is_active = $${params.length}`); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = (await db.query(
      `SELECT COUNT(*)::int n FROM users u JOIN roles r ON r.id=u.role_id ${w}`, params)).rows[0].n;
    const { rows } = await db.query(`${SELECT} ${w} ORDER BY u.name LIMIT ${limit} OFFSET ${offset}`, params);
    res.json({ success: true, data: rows, meta: { page, limit, total } });
  } catch (e) { next(e); }
};

exports.get = async (req, res, next) => {
  try {
    const { rows } = await db.query(`${SELECT} WHERE u.id=$1`, [req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'User not found');
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

exports.create = async (req, res, next) => {
  try {
    const b = req.body;
    const rid = await roleId(db, b.role);
    const hash = await bcrypt.hash(b.password, 12);
    const { rows } = await db.query(
      `INSERT INTO users (name, email, password_hash, role_id, branch_id) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [b.name, b.email, hash, rid, b.branch_id || null]);
    await audit(req, 'CREATE', 'user', rows[0].id, { email: b.email, role: b.role });
    const u = (await db.query(`${SELECT} WHERE u.id=$1`, [rows[0].id])).rows[0];
    res.status(201).json({ success: true, data: u });
  } catch (e) { next(e); }
};

exports.update = async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const b = req.body;
    if (id === req.user.id && (b.is_active === false || (b.role && b.role !== req.user.role)))
      throw new HttpError(400, 'You cannot deactivate yourself or change your own role');

    const user = await db.withTransaction(async c => {
      const cur = (await c.query(
        `SELECT u.is_active, r.name AS role FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=$1 FOR UPDATE`, [id])).rows[0];
      if (!cur) throw new HttpError(404, 'User not found');

      const losingAdmin = cur.role === 'Admin' && cur.is_active &&
        ((b.role && b.role !== 'Admin') || b.is_active === false);
      if (losingAdmin) await assertNotLastAdmin(c, id);

      const sets = []; const params = [];
      const add = (col, val) => { params.push(val); sets.push(`${col}=$${params.length}`); };
      if (b.name !== undefined) add('name', b.name);
      if (b.role !== undefined) add('role_id', await roleId(c, b.role));
      if (b.branch_id !== undefined) add('branch_id', b.branch_id);
      if (b.is_active !== undefined) add('is_active', b.is_active);
      if (!sets.length) throw new HttpError(400, 'Nothing to update');
      params.push(id);
      await c.query(`UPDATE users SET ${sets.join(', ')} WHERE id=$${params.length}`, params);
      return (await c.query(`${SELECT} WHERE u.id=$1`, [id])).rows[0];
    });
    await audit(req, 'UPDATE', 'user', id, { fields: Object.keys(b) });
    res.json({ success: true, data: user });
  } catch (e) { next(e); }
};

exports.resetPassword = async (req, res, next) => {
  try {
    const hash = await bcrypt.hash(req.body.newPassword, 12);
    const { rows } = await db.query('UPDATE users SET password_hash=$1 WHERE id=$2 RETURNING id', [hash, req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'User not found');
    await audit(req, 'RESET_PASSWORD', 'user', rows[0].id);
    res.json({ success: true, message: 'Password reset' });
  } catch (e) { next(e); }
};
