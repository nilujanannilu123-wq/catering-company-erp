const db = require('../config/db');
const HttpError = require('../utils/httpError');
const audit = require('../utils/audit');
const { pageParams } = require('../utils/pagination');
const { applyPayment } = require('../services/billing.service');
const { getSetting } = require('../utils/settings');

exports.list = async (req, res, next) => {
  try {
    const { page, limit, offset } = pageParams(req.query, [], 'created_at');
    const where = []; const params = [];
    if (req.query.q) { params.push(`%${req.query.q}%`); const i = params.length;
      where.push(`(i.invoice_no ILIKE $${i} OR c.name ILIKE $${i})`); }
    if (req.query.status) { params.push(req.query.status); where.push(`i.status = $${params.length}`); }
    if (req.query.customer_id) { params.push(Number(req.query.customer_id)); where.push(`i.customer_id = $${params.length}`); }
    if (req.query.overdue === 'true') where.push(`i.status IN ('unpaid','partial') AND i.due_date < CURRENT_DATE`);
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = (await db.query(
      `SELECT COUNT(*)::int n FROM invoices i JOIN customers c ON c.id=i.customer_id ${w}`, params)).rows[0].n;
    const { rows } = await db.query(
      `SELECT i.*, (i.total - i.amount_paid) AS balance, c.name AS customer_name, o.order_no,
              (i.status IN ('unpaid','partial') AND i.due_date < CURRENT_DATE) AS is_overdue
       FROM invoices i JOIN customers c ON c.id = i.customer_id JOIN orders o ON o.id = i.order_id
       ${w} ORDER BY i.created_at DESC LIMIT ${limit} OFFSET ${offset}`, params);
    res.json({ success: true, data: rows, meta: { page, limit, total } });
  } catch (e) { next(e); }
};

exports.get = async (req, res, next) => {
  try {
    const inv = (await db.query(
      `SELECT i.*, (i.total - i.amount_paid) AS balance, c.name AS customer_name, c.phone AS customer_phone,
              c.address AS customer_address, o.order_no
       FROM invoices i JOIN customers c ON c.id = i.customer_id JOIN orders o ON o.id = i.order_id
       WHERE i.id=$1`, [req.params.id])).rows[0];
    if (!inv) throw new HttpError(404, 'Invoice not found');
    const items = (await db.query('SELECT * FROM invoice_items WHERE invoice_id=$1 ORDER BY id', [inv.id])).rows;
    const payments = (await db.query('SELECT * FROM payments WHERE invoice_id=$1 ORDER BY paid_at, id', [inv.id])).rows;
    res.json({ success: true, data: { ...inv, items, payments } });
  } catch (e) { next(e); }
};

// Invoice is generated from a delivered order; amounts are copied from the order, never typed in.
exports.create = async (req, res, next) => {
  try {
    const { order_id, notes } = req.body;
    const due_days = req.body.due_days ?? await getSetting('invoice_due_days', 15);
    const inv = await db.withTransaction(async c => {
      const o = (await c.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE', [order_id])).rows[0];
      if (!o) throw new HttpError(400, 'Order not found');
      if (o.status !== 'delivered') throw new HttpError(400, 'Only delivered orders can be invoiced');
      const dup = await c.query(`SELECT invoice_no FROM invoices WHERE order_id=$1 AND status <> 'void'`, [order_id]);
      if (dup.rows[0]) throw new HttpError(409, `Order already invoiced (${dup.rows[0].invoice_no})`);

      const i = (await c.query(
        `INSERT INTO invoices (invoice_no, order_id, customer_id, due_date, subtotal, discount, total, notes, created_by)
         VALUES ('INV-' || to_char(now(),'YYYY') || '-' || lpad(nextval('invoice_seq')::text, 5, '0'),
                 $1,$2, CURRENT_DATE + $3::int, $4,$5,$6,$7,$8) RETURNING *`,
        [o.id, o.customer_id, due_days, o.subtotal, o.discount, o.total, notes || null, req.user.id])).rows[0];
      await c.query(
        `INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, line_total)
         SELECT $1, item_name, quantity, unit_price, line_total FROM order_items WHERE order_id=$2 ORDER BY id`,
        [i.id, o.id]);
      return i;
    });
    await audit(req, 'CREATE', 'invoice', inv.id, { invoice_no: inv.invoice_no, total: inv.total });
    res.status(201).json({ success: true, data: inv });
  } catch (e) { next(e); }
};

exports.addPayment = async (req, res, next) => {
  try {
    const b = req.body;
    const out = await db.withTransaction(async c => {
      const inv = (await c.query('SELECT * FROM invoices WHERE id=$1 FOR UPDATE', [req.params.id])).rows[0];
      if (!inv) throw new HttpError(404, 'Invoice not found');
      if (inv.status === 'void') throw new HttpError(400, 'Invoice is void');
      if (inv.status === 'paid') throw new HttpError(400, 'Invoice is already fully paid');

      const r = applyPayment(inv.total, inv.amount_paid, b.amount);
      const p = (await c.query(
        `INSERT INTO payments (invoice_id, amount, method, paid_at, reference, notes, created_by)
         VALUES ($1,$2,$3,COALESCE($4::date, CURRENT_DATE),$5,$6,$7) RETURNING *`,
        [inv.id, b.amount, b.method, b.paid_at || null, b.reference || null, b.notes || null, req.user.id])).rows[0];
      await c.query('UPDATE invoices SET amount_paid=$1, status=$2 WHERE id=$3', [r.newPaid, r.status, inv.id]);
      return { payment: p, invoice_status: r.status, balance: r.balance };
    });
    await audit(req, 'PAYMENT', 'invoice', req.params.id, { amount: b.amount, method: b.method });
    res.status(201).json({ success: true, data: out });
  } catch (e) { next(e); }
};

// Only an invoice with no payments can be voided (then the order can be re-invoiced).
exports.voidInvoice = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `UPDATE invoices SET status='void' WHERE id=$1 AND status='unpaid' AND amount_paid=0 RETURNING *`, [req.params.id]);
    if (!rows[0]) throw new HttpError(400, 'Only unpaid invoices with no payments can be voided');
    await audit(req, 'VOID', 'invoice', rows[0].id);
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};
