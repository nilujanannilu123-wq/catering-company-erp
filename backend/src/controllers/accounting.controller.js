const db = require('../config/db');
const HttpError = require('../utils/httpError');
const audit = require('../utils/audit');
const { pageParams } = require('../utils/pagination');

const FIELDS = ['category_id', 'expense_date', 'amount', 'description', 'payee', 'payment_method', 'reference', 'branch_id'];

exports.listCategories = async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT * FROM expense_categories ORDER BY name');
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
};
exports.createCategory = async (req, res, next) => {
  try {
    const { rows } = await db.query('INSERT INTO expense_categories(name) VALUES ($1) RETURNING *', [req.body.name]);
    await audit(req, 'CREATE', 'expense_category', rows[0].id);
    res.status(201).json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

exports.list = async (req, res, next) => {
  try {
    const { page, limit, offset } = pageParams(req.query, [], 'expense_date');
    const where = []; const params = [];
    if (req.query.q) { params.push(`%${req.query.q}%`); const i = params.length;
      where.push(`(e.description ILIKE $${i} OR e.payee ILIKE $${i} OR e.reference ILIKE $${i})`); }
    if (req.query.category_id) { params.push(Number(req.query.category_id)); where.push(`e.category_id = $${params.length}`); }
    if (req.query.branch_id) { params.push(Number(req.query.branch_id)); where.push(`e.branch_id = $${params.length}`); }
    if (req.query.from) { params.push(req.query.from); where.push(`e.expense_date >= $${params.length}`); }
    if (req.query.to) { params.push(req.query.to); where.push(`e.expense_date <= $${params.length}`); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const agg = (await db.query(
      `SELECT COUNT(*)::int n, COALESCE(SUM(e.amount),0) AS total_amount FROM expenses e ${w}`, params)).rows[0];
    const { rows } = await db.query(
      `SELECT e.*, c.name AS category FROM expenses e JOIN expense_categories c ON c.id = e.category_id
       ${w} ORDER BY e.expense_date DESC, e.id DESC LIMIT ${limit} OFFSET ${offset}`, params);
    res.json({ success: true, data: rows, meta: { page, limit, total: agg.n, total_amount: agg.total_amount } });
  } catch (e) { next(e); }
};

exports.create = async (req, res, next) => {
  try {
    const keys = FIELDS.filter(k => req.body[k] !== undefined);
    const { rows } = await db.query(
      `INSERT INTO expenses (${keys.join(',')}, created_by)
       VALUES (${keys.map((_, i) => '$' + (i + 1)).join(',')}, $${keys.length + 1}) RETURNING *`,
      [...keys.map(k => req.body[k]), req.user.id]);
    await audit(req, 'CREATE', 'expense', rows[0].id, { amount: rows[0].amount });
    res.status(201).json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

exports.update = async (req, res, next) => {
  try {
    const keys = FIELDS.filter(k => req.body[k] !== undefined);
    if (!keys.length) throw new HttpError(400, 'Nothing to update');
    const { rows } = await db.query(
      `UPDATE expenses SET ${keys.map((k, i) => `${k}=$${i + 1}`).join(', ')} WHERE id=$${keys.length + 1} RETURNING *`,
      [...keys.map(k => req.body[k]), req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Expense not found');
    await audit(req, 'UPDATE', 'expense', rows[0].id, { fields: keys });
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

exports.remove = async (req, res, next) => {
  try {
    const { rows } = await db.query('DELETE FROM expenses WHERE id=$1 RETURNING id, amount, description', [req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Expense not found');
    await audit(req, 'DELETE', 'expense', rows[0].id, { amount: rows[0].amount, description: rows[0].description });
    res.json({ success: true, message: 'Expense deleted' });
  } catch (e) { next(e); }
};
