const db = require('../config/db');
const HttpError = require('../utils/httpError');
const audit = require('../utils/audit');
const { pageParams } = require('../utils/pagination');

const FIELDS = ['name', 'contact_person', 'email', 'phone', 'address', 'payment_terms_days', 'is_active'];

exports.list = async (req, res, next) => {
  try {
    const { page, limit, offset, sort, dir } = pageParams(req.query, ['code', 'name', 'created_at'], 'name');
    const where = []; const params = [];
    if (req.query.q) { params.push(`%${req.query.q}%`); const i = params.length;
      where.push(`(name ILIKE $${i} OR code ILIKE $${i} OR phone ILIKE $${i})`); }
    if (req.query.active === 'true' || req.query.active === 'false') {
      params.push(req.query.active === 'true'); where.push(`is_active = $${params.length}`); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = (await db.query(`SELECT COUNT(*)::int n FROM suppliers ${w}`, params)).rows[0].n;
    const { rows } = await db.query(
      `SELECT * FROM suppliers ${w} ORDER BY ${sort} ${dir} LIMIT ${limit} OFFSET ${offset}`, params);
    res.json({ success: true, data: rows, meta: { page, limit, total } });
  } catch (e) { next(e); }
};

exports.get = async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT * FROM suppliers WHERE id=$1', [req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Supplier not found');
    const bal = (await db.query(
      `SELECT COALESCE(SUM(amount) FILTER (WHERE status='unpaid'),0) AS outstanding
       FROM supplier_invoices WHERE supplier_id=$1`, [req.params.id])).rows[0];
    res.json({ success: true, data: { ...rows[0], ...bal } });
  } catch (e) { next(e); }
};

exports.create = async (req, res, next) => {
  try {
    const keys = FIELDS.filter(k => req.body[k] !== undefined);
    const { rows } = await db.query(
      `INSERT INTO suppliers (code, ${keys.join(',')})
       VALUES ('SUP-' || lpad(nextval('supplier_seq')::text, 5, '0'), ${keys.map((_, i) => '$' + (i + 1)).join(',')})
       RETURNING *`, keys.map(k => req.body[k]));
    await audit(req, 'CREATE', 'supplier', rows[0].id, { code: rows[0].code });
    res.status(201).json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

exports.update = async (req, res, next) => {
  try {
    const keys = FIELDS.filter(k => req.body[k] !== undefined);
    if (!keys.length) throw new HttpError(400, 'Nothing to update');
    const { rows } = await db.query(
      `UPDATE suppliers SET ${keys.map((k, i) => `${k}=$${i + 1}`).join(', ')}
       WHERE id=$${keys.length + 1} RETURNING *`, [...keys.map(k => req.body[k]), req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Supplier not found');
    await audit(req, 'UPDATE', 'supplier', rows[0].id, { fields: keys });
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

exports.remove = async (req, res, next) => {
  try {
    const { rows } = await db.query('UPDATE suppliers SET is_active=false WHERE id=$1 RETURNING id', [req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Supplier not found');
    await audit(req, 'DEACTIVATE', 'supplier', rows[0].id);
    res.json({ success: true, message: 'Supplier deactivated' });
  } catch (e) { next(e); }
};
