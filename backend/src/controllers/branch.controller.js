const db = require('../config/db');
const HttpError = require('../utils/httpError');
const audit = require('../utils/audit');

const FIELDS = ['code', 'name', 'address', 'phone', 'is_active'];

exports.list = async (req, res, next) => {
  try {
    const where = []; const params = [];
    if (req.query.q) { params.push(`%${req.query.q}%`); where.push(`(name ILIKE $1 OR code ILIKE $1)`); }
    if (req.query.active === 'true' || req.query.active === 'false') {
      params.push(req.query.active === 'true'); where.push(`is_active = $${params.length}`); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const { rows } = await db.query(
      `SELECT b.*, (SELECT COUNT(*)::int FROM employees e WHERE e.branch_id = b.id AND e.status='active') AS employees
       FROM branches b ${w} ORDER BY b.code`, params);
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
};

exports.get = async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT * FROM branches WHERE id=$1', [req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Branch not found');
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

exports.create = async (req, res, next) => {
  try {
    const keys = FIELDS.filter(k => req.body[k] !== undefined);
    const { rows } = await db.query(
      `INSERT INTO branches (${keys.join(',')}) VALUES (${keys.map((_, i) => '$' + (i + 1)).join(',')}) RETURNING *`,
      keys.map(k => req.body[k]));
    await audit(req, 'CREATE', 'branch', rows[0].id, { code: rows[0].code });
    res.status(201).json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

exports.update = async (req, res, next) => {
  try {
    const keys = FIELDS.filter(k => req.body[k] !== undefined);
    if (!keys.length) throw new HttpError(400, 'Nothing to update');
    const { rows } = await db.query(
      `UPDATE branches SET ${keys.map((k, i) => `${k}=$${i + 1}`).join(', ')} WHERE id=$${keys.length + 1} RETURNING *`,
      [...keys.map(k => req.body[k]), req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Branch not found');
    await audit(req, 'UPDATE', 'branch', rows[0].id, { fields: keys });
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

exports.remove = async (req, res, next) => {
  try {
    const { rows } = await db.query('UPDATE branches SET is_active=false WHERE id=$1 RETURNING id', [req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Branch not found');
    await audit(req, 'DEACTIVATE', 'branch', rows[0].id);
    res.json({ success: true, message: 'Branch deactivated' });
  } catch (e) { next(e); }
};
