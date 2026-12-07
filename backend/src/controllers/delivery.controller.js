const db = require('../config/db');
const HttpError = require('../utils/httpError');
const audit = require('../utils/audit');
const { pageParams } = require('../utils/pagination');
const notify = require('../utils/notify');

/* ---------- Vehicles ---------- */
const VFIELDS = ['plate_no', 'type', 'model', 'status', 'is_active'];

exports.listVehicles = async (req, res, next) => {
  try {
    const where = []; const params = [];
    if (req.query.status) { params.push(req.query.status); where.push(`status = $${params.length}`); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const { rows } = await db.query(`SELECT * FROM vehicles ${w} ORDER BY plate_no`, params);
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
};

exports.createVehicle = async (req, res, next) => {
  try {
    const keys = VFIELDS.filter(k => req.body[k] !== undefined);
    const { rows } = await db.query(
      `INSERT INTO vehicles (${keys.join(',')}) VALUES (${keys.map((_, i) => '$' + (i + 1)).join(',')}) RETURNING *`,
      keys.map(k => req.body[k]));
    await audit(req, 'CREATE', 'vehicle', rows[0].id, { plate_no: rows[0].plate_no });
    res.status(201).json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

exports.updateVehicle = async (req, res, next) => {
  try {
    const keys = VFIELDS.filter(k => req.body[k] !== undefined);
    if (!keys.length) throw new HttpError(400, 'Nothing to update');
    // a vehicle on a trip cannot be changed to maintenance/inactive until the trip ends
    const cur = (await db.query('SELECT status FROM vehicles WHERE id=$1', [req.params.id])).rows[0];
    if (!cur) throw new HttpError(404, 'Vehicle not found');
    if (cur.status === 'on_trip' && (req.body.status || req.body.is_active === false))
      throw new HttpError(400, 'Vehicle is on a trip; complete the delivery first');
    const { rows } = await db.query(
      `UPDATE vehicles SET ${keys.map((k, i) => `${k}=$${i + 1}`).join(', ')}
       WHERE id=$${keys.length + 1} RETURNING *`, [...keys.map(k => req.body[k]), req.params.id]);
    await audit(req, 'UPDATE', 'vehicle', rows[0].id, { fields: keys });
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

/* ---------- Deliveries ---------- */
const BASE = `SELECT d.*, o.order_no, o.venue, v.plate_no, e.name AS driver_name, c.name AS customer_name
  FROM deliveries d JOIN orders o ON o.id = d.order_id JOIN customers c ON c.id = o.customer_id
  JOIN vehicles v ON v.id = d.vehicle_id JOIN employees e ON e.id = d.driver_id`;

exports.list = async (req, res, next) => {
  try {
    const { page, limit, offset } = pageParams(req.query, [], 'scheduled_at');
    const where = []; const params = [];
    if (req.query.status) { params.push(req.query.status); where.push(`d.status = $${params.length}`); }
    if (req.query.date) { params.push(req.query.date); where.push(`d.scheduled_at::date = $${params.length}`); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = (await db.query(`SELECT COUNT(*)::int n FROM deliveries d ${w}`, params)).rows[0].n;
    const { rows } = await db.query(`${BASE} ${w} ORDER BY d.scheduled_at DESC LIMIT ${limit} OFFSET ${offset}`, params);
    res.json({ success: true, data: rows, meta: { page, limit, total } });
  } catch (e) { next(e); }
};

exports.get = async (req, res, next) => {
  try {
    const { rows } = await db.query(`${BASE} WHERE d.id=$1`, [req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Delivery not found');
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

exports.schedule = async (req, res, next) => {
  try {
    const b = req.body;
    const d = await db.withTransaction(async c => {
      const o = (await c.query('SELECT status FROM orders WHERE id=$1 FOR UPDATE', [b.order_id])).rows[0];
      if (!o) throw new HttpError(400, 'Order not found');
      if (!['confirmed', 'preparing', 'ready'].includes(o.status))
        throw new HttpError(400, `Cannot schedule delivery for a "${o.status}" order`);
      const live = await c.query(
        `SELECT 1 FROM deliveries WHERE order_id=$1 AND status IN ('scheduled','out_for_delivery')`, [b.order_id]);
      if (live.rows[0]) throw new HttpError(409, 'This order already has an active delivery');
      const v = (await c.query('SELECT status, is_active FROM vehicles WHERE id=$1', [b.vehicle_id])).rows[0];
      if (!v || !v.is_active) throw new HttpError(400, 'Vehicle not found or inactive');
      if (v.status === 'maintenance') throw new HttpError(400, 'Vehicle is under maintenance');
      const e = (await c.query('SELECT status FROM employees WHERE id=$1', [b.driver_id])).rows[0];
      if (!e || e.status !== 'active') throw new HttpError(400, 'Driver not found or not an active employee');
      return (await c.query(
        `INSERT INTO deliveries (delivery_no, order_id, vehicle_id, driver_id, scheduled_at, notes, created_by)
         VALUES ('DEL-' || to_char(now(),'YYYY') || '-' || lpad(nextval('delivery_seq')::text, 5, '0'), $1,$2,$3,$4,$5,$6)
         RETURNING *`,
        [b.order_id, b.vehicle_id, b.driver_id, b.scheduled_at, b.notes || null, req.user.id])).rows[0];
    });
    await audit(req, 'SCHEDULE', 'delivery', d.id, { delivery_no: d.delivery_no });
    res.status(201).json({ success: true, data: d });
  } catch (e) { next(e); }
};

// Scheduled -> Out for delivery (order must be ready, vehicle free)
exports.dispatch = async (req, res, next) => {
  try {
    const d = await db.withTransaction(async c => {
      const cur = (await c.query('SELECT * FROM deliveries WHERE id=$1 FOR UPDATE', [req.params.id])).rows[0];
      if (!cur) throw new HttpError(404, 'Delivery not found');
      if (cur.status !== 'scheduled') throw new HttpError(400, 'Only scheduled deliveries can be dispatched');
      const o = (await c.query('SELECT status FROM orders WHERE id=$1', [cur.order_id])).rows[0];
      if (o.status !== 'ready') throw new HttpError(400, 'Order is not marked ready by the kitchen yet');
      const v = await c.query(
        `UPDATE vehicles SET status='on_trip' WHERE id=$1 AND status='available' AND is_active RETURNING id`, [cur.vehicle_id]);
      if (!v.rows[0]) throw new HttpError(400, 'Vehicle is not available');
      return (await c.query(
        `UPDATE deliveries SET status='out_for_delivery', dispatched_at=now() WHERE id=$1 RETURNING *`, [cur.id])).rows[0];
    });
    await audit(req, 'DISPATCH', 'delivery', d.id);
    res.json({ success: true, data: d });
  } catch (e) { next(e); }
};

// Out for delivery -> Delivered: frees the vehicle and marks the order delivered.
exports.complete = async (req, res, next) => {
  try {
    const d = await db.withTransaction(async c => {
      const cur = (await c.query('SELECT * FROM deliveries WHERE id=$1 FOR UPDATE', [req.params.id])).rows[0];
      if (!cur) throw new HttpError(404, 'Delivery not found');
      if (cur.status !== 'out_for_delivery') throw new HttpError(400, 'Only deliveries that are out can be completed');
      const o = await c.query(
        `UPDATE orders SET status='delivered', updated_at=now() WHERE id=$1 AND status='ready' RETURNING id`, [cur.order_id]);
      if (!o.rows[0]) throw new HttpError(409, 'Order is not in "ready" status');
      await c.query(`UPDATE vehicles SET status='available' WHERE id=$1`, [cur.vehicle_id]);
      return (await c.query(
        `UPDATE deliveries SET status='delivered', delivered_at=now(), notes=COALESCE($2, notes) WHERE id=$1 RETURNING *`,
        [cur.id, req.body.notes || null])).rows[0];
    });
    await audit(req, 'COMPLETE', 'delivery', d.id);
    await notify.toRoles(['Accountant'], 'Ready to invoice', `Delivery ${d.delivery_no} completed; the order can now be invoiced`, `/orders/${d.order_id}`, req.user.id);
    res.json({ success: true, data: d });
  } catch (e) { next(e); }
};

exports.fail = async (req, res, next) => {
  try {
    if (!req.body.notes) throw new HttpError(400, 'Please give a reason in notes');
    const d = await db.withTransaction(async c => {
      const cur = (await c.query('SELECT * FROM deliveries WHERE id=$1 FOR UPDATE', [req.params.id])).rows[0];
      if (!cur) throw new HttpError(404, 'Delivery not found');
      if (cur.status !== 'out_for_delivery') throw new HttpError(400, 'Only deliveries that are out can be marked failed');
      await c.query(`UPDATE vehicles SET status='available' WHERE id=$1`, [cur.vehicle_id]);
      return (await c.query(
        `UPDATE deliveries SET status='failed', notes=$2 WHERE id=$1 RETURNING *`, [cur.id, req.body.notes])).rows[0];
    });
    await audit(req, 'FAIL', 'delivery', d.id, { reason: req.body.notes });
    res.json({ success: true, data: d });
  } catch (e) { next(e); }
};
