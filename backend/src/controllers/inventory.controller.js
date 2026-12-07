const db = require('../config/db');
const HttpError = require('../utils/httpError');
const audit = require('../utils/audit');
const { pageParams } = require('../utils/pagination');

const FIELDS = ['name', 'category', 'unit', 'reorder_level', 'is_active'];
const SORTABLE = ['sku', 'name', 'quantity_on_hand', 'avg_cost', 'category'];

exports.listItems = async (req, res, next) => {
  try {
    const { page, limit, offset, sort, dir } = pageParams(req.query, SORTABLE, 'name');
    const where = []; const params = [];
    if (req.query.q) { params.push(`%${req.query.q}%`); const i = params.length;
      where.push(`(name ILIKE $${i} OR sku ILIKE $${i})`); }
    if (req.query.category) { params.push(req.query.category); where.push(`category = $${params.length}`); }
    if (req.query.low === 'true') where.push('quantity_on_hand <= reorder_level');
    if (req.query.active === 'true' || req.query.active === 'false') {
      params.push(req.query.active === 'true'); where.push(`is_active = $${params.length}`); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = (await db.query(`SELECT COUNT(*)::int n FROM inventory_items ${w}`, params)).rows[0].n;
    const { rows } = await db.query(
      `SELECT *, (quantity_on_hand <= reorder_level) AS is_low,
              ROUND(quantity_on_hand * avg_cost, 3) AS stock_value
       FROM inventory_items ${w} ORDER BY ${sort} ${dir} LIMIT ${limit} OFFSET ${offset}`, params);
    res.json({ success: true, data: rows, meta: { page, limit, total } });
  } catch (e) { next(e); }
};

exports.getItem = async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT * FROM inventory_items WHERE id=$1', [req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Item not found');
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

// Stock quantity is never set here; it only changes through movements/receipts.
exports.createItem = async (req, res, next) => {
  try {
    const b = req.body;
    const keys = FIELDS.filter(k => b[k] !== undefined);
    const skuSql = b.sku ? `$${keys.length + 1}` : `'INV-' || lpad(nextval('item_seq')::text, 5, '0')`;
    const params = keys.map(k => b[k]); if (b.sku) params.push(b.sku);
    const { rows } = await db.query(
      `INSERT INTO inventory_items (sku, ${keys.join(',')})
       VALUES (${skuSql}, ${keys.map((_, i) => '$' + (i + 1)).join(',')}) RETURNING *`, params);
    await audit(req, 'CREATE', 'inventory_item', rows[0].id, { sku: rows[0].sku });
    res.status(201).json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

exports.updateItem = async (req, res, next) => {
  try {
    const keys = FIELDS.filter(k => req.body[k] !== undefined);
    if (!keys.length) throw new HttpError(400, 'Nothing to update');
    const { rows } = await db.query(
      `UPDATE inventory_items SET ${keys.map((k, i) => `${k}=$${i + 1}`).join(', ')}
       WHERE id=$${keys.length + 1} RETURNING *`, [...keys.map(k => req.body[k]), req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Item not found');
    await audit(req, 'UPDATE', 'inventory_item', rows[0].id, { fields: keys });
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

exports.listMovements = async (req, res, next) => {
  try {
    const { page, limit, offset } = pageParams(req.query, [], 'created_at');
    const where = []; const params = [];
    if (req.query.item_id) { params.push(Number(req.query.item_id)); where.push(`m.item_id = $${params.length}`); }
    if (req.query.type) { params.push(req.query.type); where.push(`m.type = $${params.length}`); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = (await db.query(`SELECT COUNT(*)::int n FROM stock_movements m ${w}`, params)).rows[0].n;
    const { rows } = await db.query(
      `SELECT m.*, i.name AS item_name, i.sku, i.unit
       FROM stock_movements m JOIN inventory_items i ON i.id = m.item_id
       ${w} ORDER BY m.created_at DESC, m.id DESC LIMIT ${limit} OFFSET ${offset}`, params);
    res.json({ success: true, data: rows, meta: { page, limit, total } });
  } catch (e) { next(e); }
};

// Usage (deduct) or manual adjustment (+/-). Never allowed to drive stock below zero.
exports.addMovement = async (req, res, next) => {
  try {
    const { item_id, type, notes } = req.body;
    if (type === 'adjustment' && !['Storekeeper', 'Manager', 'Admin'].includes(req.user.role))
      throw new HttpError(403, 'Only Storekeeper or Manager can adjust stock');
    if (type === 'adjustment' && !notes) throw new HttpError(400, 'A reason (notes) is required for adjustments');

    const delta = type === 'usage' ? -Math.abs(req.body.quantity) : req.body.quantity;
    const result = await db.withTransaction(async c => {
      const { rows } = await c.query(
        `UPDATE inventory_items SET quantity_on_hand = quantity_on_hand + $1
         WHERE id = $2 AND is_active = true AND quantity_on_hand + $1 >= 0 RETURNING *`, [delta, item_id]);
      if (!rows[0]) {
        const ex = await c.query('SELECT quantity_on_hand, is_active FROM inventory_items WHERE id=$1', [item_id]);
        if (!ex.rows[0]) throw new HttpError(404, 'Item not found');
        if (!ex.rows[0].is_active) throw new HttpError(400, 'Item is inactive');
        throw new HttpError(400, `Insufficient stock (on hand: ${ex.rows[0].quantity_on_hand})`);
      }
      const m = (await c.query(
        `INSERT INTO stock_movements (item_id, type, quantity, unit_cost, ref_type, notes, created_by)
         VALUES ($1,$2,$3,$4,'manual',$5,$6) RETURNING *`,
        [item_id, type, delta, rows[0].avg_cost, notes || null, req.user.id])).rows[0];
      return { item: rows[0], movement: m };
    });
    await audit(req, type.toUpperCase(), 'inventory_item', item_id, { quantity: delta });
    res.status(201).json({ success: true, data: result });
  } catch (e) { next(e); }
};
