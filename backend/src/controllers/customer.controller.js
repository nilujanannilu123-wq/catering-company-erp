const db = require('../config/db');
const HttpError = require('../utils/httpError');
const audit = require('../utils/audit');
const { pageParams } = require('../utils/pagination');

const FIELDS = ['name', 'type', 'email', 'phone', 'address', 'notes', 'is_active'];
const SORTABLE = ['code', 'name', 'created_at'];

exports.list = async (req, res, next) => {
  try {
    const { page, limit, offset, sort, dir } = pageParams(req.query, SORTABLE, 'name');
    const where = []; const params = [];
    if (req.query.q) {
      params.push(`%${req.query.q}%`);
      const i = params.length;
      where.push(`(name ILIKE $${i} OR code ILIKE $${i} OR phone ILIKE $${i} OR email ILIKE $${i})`);
    }
    if (req.query.type) { params.push(req.query.type); where.push(`type = $${params.length}`); }
    if (req.query.active === 'true' || req.query.active === 'false') {
      params.push(req.query.active === 'true'); where.push(`is_active = $${params.length}`);
    }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = (await db.query(`SELECT COUNT(*)::int n FROM customers ${w}`, params)).rows[0].n;
    const { rows } = await db.query(
      `SELECT * FROM customers ${w} ORDER BY ${sort} ${dir} LIMIT ${limit} OFFSET ${offset}`, params);
    res.json({ success: true, data: rows, meta: { page, limit, total } });
  } catch (e) { next(e); }
};

exports.get = async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT * FROM customers WHERE id=$1', [req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Customer not found');
    const stats = (await db.query(
      `SELECT COUNT(*)::int AS orders, COALESCE(SUM(total) FILTER (WHERE status <> 'cancelled'),0) AS lifetime_value
       FROM orders WHERE customer_id=$1`, [req.params.id])).rows[0];
    res.json({ success: true, data: { ...rows[0], ...stats } });
  } catch (e) { next(e); }
};

exports.create = async (req, res, next) => {
  try {
    const keys = FIELDS.filter(k => req.body[k] !== undefined);
    const { rows } = await db.query(
      `INSERT INTO customers (code, ${keys.join(',')})
       VALUES ('CUS-' || lpad(nextval('customer_seq')::text, 5, '0'), ${keys.map((_, i) => '$' + (i + 1)).join(',')})
       RETURNING *`, keys.map(k => req.body[k]));
    await audit(req, 'CREATE', 'customer', rows[0].id, { code: rows[0].code });
    res.status(201).json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

exports.update = async (req, res, next) => {
  try {
    const keys = FIELDS.filter(k => req.body[k] !== undefined);
    if (!keys.length) throw new HttpError(400, 'Nothing to update');
    const { rows } = await db.query(
      `UPDATE customers SET ${keys.map((k, i) => `${k}=$${i + 1}`).join(', ')}, updated_at=now()
       WHERE id=$${keys.length + 1} RETURNING *`, [...keys.map(k => req.body[k]), req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Customer not found');
    await audit(req, 'UPDATE', 'customer', rows[0].id, { fields: keys });
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

// Soft delete so order history is kept.
exports.remove = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      'UPDATE customers SET is_active=false, updated_at=now() WHERE id=$1 RETURNING id', [req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Customer not found');
    await audit(req, 'DEACTIVATE', 'customer', rows[0].id);
    res.json({ success: true, message: 'Customer deactivated' });
  } catch (e) { next(e); }
};
