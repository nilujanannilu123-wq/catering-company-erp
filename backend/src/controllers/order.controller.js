const db = require('../config/db');
const HttpError = require('../utils/httpError');
const audit = require('../utils/audit');
const { pageParams } = require('../utils/pagination');
const notify = require('../utils/notify');
const { calcOrderTotals, canTransition, STATUS_ROLES } = require('../services/order.service');

const SORTABLE = ['order_no', 'event_date', 'total', 'status', 'created_at'];
const kuwaitToday = () => new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);

// Prices come from the DB, never from the client.
async function priceItems(c, items) {
  const ids = [...new Set(items.map(i => i.menu_item_id))];
  const { rows } = await c.query(
    'SELECT id, name, unit_price FROM menu_items WHERE id = ANY($1) AND is_available = true', [ids]);
  const map = new Map(rows.map(r => [r.id, r]));
  const missing = ids.filter(id => !map.has(id));
  if (missing.length) throw new HttpError(400, `Menu item(s) not found or unavailable: ${missing.join(', ')}`);
  return items.map(i => ({ ...i, item_name: map.get(i.menu_item_id).name, unit_price: Number(map.get(i.menu_item_id).unit_price) }));
}

async function insertItems(c, orderId, priced, totals) {
  for (let i = 0; i < priced.length; i++) {
    const l = priced[i];
    await c.query(
      `INSERT INTO order_items (order_id, menu_item_id, item_name, quantity, unit_price, line_total)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [orderId, l.menu_item_id, l.item_name, l.quantity, l.unit_price, totals.line_totals[i]]);
  }
}

async function assertCustomer(c, id) {
  const r = await c.query('SELECT is_active FROM customers WHERE id=$1', [id]);
  if (!r.rows[0]) throw new HttpError(400, 'Customer not found');
  if (!r.rows[0].is_active) throw new HttpError(400, 'Customer is deactivated');
}

exports.list = async (req, res, next) => {
  try {
    const { page, limit, offset, sort, dir } = pageParams(req.query, SORTABLE, 'event_date');
    const where = []; const params = [];
    if (req.query.q) {
      params.push(`%${req.query.q}%`); const i = params.length;
      where.push(`(o.order_no ILIKE $${i} OR c.name ILIKE $${i})`);
    }
    if (req.query.status) { params.push(req.query.status); where.push(`o.status = $${params.length}`); }
    if (req.query.customer_id) { params.push(Number(req.query.customer_id)); where.push(`o.customer_id = $${params.length}`); }
    if (req.query.from) { params.push(req.query.from); where.push(`o.event_date >= $${params.length}`); }
    if (req.query.to) { params.push(req.query.to); where.push(`o.event_date <= $${params.length}`); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = (await db.query(
      `SELECT COUNT(*)::int n FROM orders o JOIN customers c ON c.id=o.customer_id ${w}`, params)).rows[0].n;
    const { rows } = await db.query(
      `SELECT o.*, c.name AS customer_name, c.code AS customer_code
       FROM orders o JOIN customers c ON c.id = o.customer_id
       ${w} ORDER BY o.${sort} ${dir} LIMIT ${limit} OFFSET ${offset}`, params);
    res.json({ success: true, data: rows, meta: { page, limit, total } });
  } catch (e) { next(e); }
};

exports.get = async (req, res, next) => {
  try {
    const o = (await db.query(
      `SELECT o.*, c.name AS customer_name, c.code AS customer_code, c.phone AS customer_phone
       FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id=$1`, [req.params.id])).rows[0];
    if (!o) throw new HttpError(404, 'Order not found');
    const items = (await db.query('SELECT * FROM order_items WHERE order_id=$1 ORDER BY id', [o.id])).rows;
    res.json({ success: true, data: { ...o, items } });
  } catch (e) { next(e); }
};

exports.create = async (req, res, next) => {
  try {
    const b = req.body;
    if (b.event_date < kuwaitToday()) throw new HttpError(400, 'Event date cannot be in the past');
    const order = await db.withTransaction(async c => {
      await assertCustomer(c, b.customer_id);
      const priced = await priceItems(c, b.items);
      const totals = calcOrderTotals(priced, b.discount);
      const o = (await c.query(
        `INSERT INTO orders (order_no, customer_id, branch_id, event_date, event_time, venue, guests,
           subtotal, discount, total, notes, created_by)
         VALUES ('ORD-' || to_char(now(),'YYYY') || '-' || lpad(nextval('order_seq')::text, 5, '0'),
           $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
        [b.customer_id, b.branch_id || null, b.event_date, b.event_time || null, b.venue, b.guests,
         totals.subtotal, totals.discount, totals.total, b.notes || null, req.user.id])).rows[0];
      await insertItems(c, o.id, priced, totals);
      return o;
    });
    await audit(req, 'CREATE', 'order', order.id, { order_no: order.order_no, total: order.total });
    res.status(201).json({ success: true, data: order });
  } catch (e) { next(e); }
};

// Only draft orders can be edited; items are replaced and totals recalculated.
exports.update = async (req, res, next) => {
  try {
    const b = req.body;
    const order = await db.withTransaction(async c => {
      const cur = (await c.query('SELECT status FROM orders WHERE id=$1 FOR UPDATE', [req.params.id])).rows[0];
      if (!cur) throw new HttpError(404, 'Order not found');
      if (cur.status !== 'draft') throw new HttpError(400, 'Only draft orders can be edited');
      await assertCustomer(c, b.customer_id);
      const priced = await priceItems(c, b.items);
      const totals = calcOrderTotals(priced, b.discount);
      const o = (await c.query(
        `UPDATE orders SET customer_id=$1, branch_id=$2, event_date=$3, event_time=$4, venue=$5, guests=$6,
           subtotal=$7, discount=$8, total=$9, notes=$10, updated_at=now()
         WHERE id=$11 RETURNING *`,
        [b.customer_id, b.branch_id || null, b.event_date, b.event_time || null, b.venue, b.guests,
         totals.subtotal, totals.discount, totals.total, b.notes || null, req.params.id])).rows[0];
      await c.query('DELETE FROM order_items WHERE order_id=$1', [o.id]);
      await insertItems(c, o.id, priced, totals);
      return o;
    });
    await audit(req, 'UPDATE', 'order', order.id, { total: order.total });
    res.json({ success: true, data: order });
  } catch (e) { next(e); }
};

exports.changeStatus = async (req, res, next) => {
  try {
    const to = req.body.status;
    if (to === 'preparing')
      throw new HttpError(400, 'Use POST /api/kitchen/orders/:id/start so ingredients are issued from stock');
    if (to === 'delivered')
      throw new HttpError(400, 'Orders become delivered when the delivery is completed (POST /api/deliveries/:id/complete)');
    const allowed = STATUS_ROLES[to] || [];
    if (req.user.role !== 'Admin' && !allowed.includes(req.user.role))
      throw new HttpError(403, `Your role cannot set an order to "${to}"`);

    const cur = (await db.query('SELECT status FROM orders WHERE id=$1', [req.params.id])).rows[0];
    if (!cur) throw new HttpError(404, 'Order not found');
    if (!canTransition(cur.status, to)) throw new HttpError(400, `Cannot change order from "${cur.status}" to "${to}"`);

    // WHERE status = old guards against two people changing it at once.
    const { rows } = await db.query(
      'UPDATE orders SET status=$1, updated_at=now() WHERE id=$2 AND status=$3 RETURNING *',
      [to, req.params.id, cur.status]);
    if (!rows[0]) throw new HttpError(409, 'Order status changed by someone else, please refresh');
    await audit(req, 'STATUS', 'order', rows[0].id, { from: cur.status, to });
    const o = rows[0];
    if (to === 'confirmed') await notify.toRoles(['Kitchen', 'Manager'], 'New confirmed order', `${o.order_no} for ${String(o.event_date).slice(0, 10)} is ready for preparation`, `/orders/${o.id}`, req.user.id);
    if (to === 'ready') await notify.toRoles(['Sales', 'Manager'], 'Order ready', `${o.order_no} is ready for delivery`, `/orders/${o.id}`, req.user.id);
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};
