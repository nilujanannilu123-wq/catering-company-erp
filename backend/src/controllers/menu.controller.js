const db = require('../config/db');
const HttpError = require('../utils/httpError');
const audit = require('../utils/audit');
const { pageParams } = require('../utils/pagination');

const FIELDS = ['category_id', 'name', 'description', 'unit', 'unit_price', 'cost_price', 'is_available'];
const SORTABLE = ['name', 'unit_price', 'created_at'];

exports.listCategories = async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT * FROM menu_categories ORDER BY name');
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
};

exports.createCategory = async (req, res, next) => {
  try {
    const { rows } = await db.query('INSERT INTO menu_categories(name) VALUES ($1) RETURNING *', [req.body.name]);
    await audit(req, 'CREATE', 'menu_category', rows[0].id);
    res.status(201).json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

exports.list = async (req, res, next) => {
  try {
    const { page, limit, offset, sort, dir } = pageParams(req.query, SORTABLE, 'name');
    const where = []; const params = [];
    if (req.query.q) { params.push(`%${req.query.q}%`); where.push(`m.name ILIKE $${params.length}`); }
    if (req.query.category_id) { params.push(Number(req.query.category_id)); where.push(`m.category_id = $${params.length}`); }
    if (req.query.available === 'true' || req.query.available === 'false') {
      params.push(req.query.available === 'true'); where.push(`m.is_available = $${params.length}`);
    }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = (await db.query(`SELECT COUNT(*)::int n FROM menu_items m ${w}`, params)).rows[0].n;
    const { rows } = await db.query(
      `SELECT m.*, c.name AS category FROM menu_items m
       LEFT JOIN menu_categories c ON c.id = m.category_id
       ${w} ORDER BY m.${sort} ${dir} LIMIT ${limit} OFFSET ${offset}`, params);
    res.json({ success: true, data: rows, meta: { page, limit, total } });
  } catch (e) { next(e); }
};

exports.get = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT m.*, c.name AS category FROM menu_items m
       LEFT JOIN menu_categories c ON c.id = m.category_id WHERE m.id=$1`, [req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Menu item not found');
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

exports.create = async (req, res, next) => {
  try {
    const keys = FIELDS.filter(k => req.body[k] !== undefined);
    const { rows } = await db.query(
      `INSERT INTO menu_items (${keys.join(',')}) VALUES (${keys.map((_, i) => '$' + (i + 1)).join(',')}) RETURNING *`,
      keys.map(k => req.body[k]));
    await audit(req, 'CREATE', 'menu_item', rows[0].id, { name: rows[0].name });
    res.status(201).json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

exports.update = async (req, res, next) => {
  try {
    const keys = FIELDS.filter(k => req.body[k] !== undefined);
    if (!keys.length) throw new HttpError(400, 'Nothing to update');
    const { rows } = await db.query(
      `UPDATE menu_items SET ${keys.map((k, i) => `${k}=$${i + 1}`).join(', ')}
       WHERE id=$${keys.length + 1} RETURNING *`, [...keys.map(k => req.body[k]), req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Menu item not found');
    await audit(req, 'UPDATE', 'menu_item', rows[0].id, { fields: keys });
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

// Deletes if never ordered; otherwise just hides the item from new orders.
exports.remove = async (req, res, next) => {
  try {
    let message;
    try {
      const r = await db.query('DELETE FROM menu_items WHERE id=$1 RETURNING id', [req.params.id]);
      if (!r.rows[0]) throw new HttpError(404, 'Menu item not found');
      message = 'Menu item deleted';
    } catch (e) {
      if (e.code !== '23503') throw e;
      await db.query('UPDATE menu_items SET is_available=false WHERE id=$1', [req.params.id]);
      message = 'Item is used in past orders, so it was marked unavailable instead of deleted';
    }
    await audit(req, 'DELETE', 'menu_item', req.params.id);
    res.json({ success: true, message });
  } catch (e) { next(e); }
};
