const db = require('../config/db');
const HttpError = require('../utils/httpError');
const audit = require('../utils/audit');
const { pageParams } = require('../utils/pagination');
const notify = require('../utils/notify');
const { calcAvgCost, calcPoTotal, checkReceiptQty } = require('../services/stock.service');

async function assertItemsExist(c, ids) {
  const uniq = [...new Set(ids)];
  const r = await c.query('SELECT COUNT(*)::int n FROM inventory_items WHERE id = ANY($1) AND is_active', [uniq]);
  if (r.rows[0].n !== uniq.length) throw new HttpError(400, 'One or more inventory items not found or inactive');
}

/* ---------- Purchase requests ---------- */
exports.listRequests = async (req, res, next) => {
  try {
    const { page, limit, offset } = pageParams(req.query, [], 'created_at');
    const where = []; const params = [];
    if (req.query.status) { params.push(req.query.status); where.push(`r.status = $${params.length}`); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = (await db.query(`SELECT COUNT(*)::int n FROM purchase_requests r ${w}`, params)).rows[0].n;
    const { rows } = await db.query(
      `SELECT r.*, u.name AS requested_by_name FROM purchase_requests r
       JOIN users u ON u.id = r.requested_by ${w}
       ORDER BY r.created_at DESC LIMIT ${limit} OFFSET ${offset}`, params);
    res.json({ success: true, data: rows, meta: { page, limit, total } });
  } catch (e) { next(e); }
};

exports.getRequest = async (req, res, next) => {
  try {
    const r = (await db.query(
      `SELECT r.*, u.name AS requested_by_name FROM purchase_requests r
       JOIN users u ON u.id = r.requested_by WHERE r.id=$1`, [req.params.id])).rows[0];
    if (!r) throw new HttpError(404, 'Purchase request not found');
    const items = (await db.query(
      `SELECT pi.*, i.name AS item_name, i.unit FROM purchase_request_items pi
       JOIN inventory_items i ON i.id = pi.item_id WHERE pi.request_id=$1 ORDER BY pi.id`, [r.id])).rows;
    res.json({ success: true, data: { ...r, items } });
  } catch (e) { next(e); }
};

exports.createRequest = async (req, res, next) => {
  try {
    const { notes, items } = req.body;
    const pr = await db.withTransaction(async c => {
      await assertItemsExist(c, items.map(i => i.item_id));
      const r = (await c.query(
        `INSERT INTO purchase_requests (pr_no, requested_by, notes)
         VALUES ('PR-' || to_char(now(),'YYYY') || '-' || lpad(nextval('pr_seq')::text, 5, '0'), $1, $2) RETURNING *`,
        [req.user.id, notes || null])).rows[0];
      for (const i of items)
        await c.query('INSERT INTO purchase_request_items (request_id,item_id,quantity) VALUES ($1,$2,$3)',
          [r.id, i.item_id, i.quantity]);
      return r;
    });
    await audit(req, 'CREATE', 'purchase_request', pr.id, { pr_no: pr.pr_no });
    await notify.toRoles(['Manager'], 'Purchase request waiting', `${pr.pr_no} needs your approval`, `/purchase/requests/${pr.id}`, req.user.id);
    res.status(201).json({ success: true, data: pr });
  } catch (e) { next(e); }
};

const decide = (to) => async (req, res, next) => {
  try {
    const cur = (await db.query('SELECT status, requested_by FROM purchase_requests WHERE id=$1', [req.params.id])).rows[0];
    if (!cur) throw new HttpError(404, 'Purchase request not found');
    if (cur.requested_by === req.user.id && req.user.role !== 'Admin')
      throw new HttpError(403, 'You cannot approve or reject your own request');
    const { rows } = await db.query(
      `UPDATE purchase_requests SET status=$1, decided_by=$2, decided_at=now()
       WHERE id=$3 AND status='pending' RETURNING *`, [to, req.user.id, req.params.id]);
    if (!rows[0]) throw new HttpError(400, 'Only pending requests can be approved or rejected');
    await audit(req, to.toUpperCase(), 'purchase_request', rows[0].id);
    await notify.toUser(cur.requested_by, `Purchase request ${to}`, `${rows[0].pr_no} was ${to}`, `/purchase/requests/${rows[0].id}`);
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};
exports.approveRequest = decide('approved');
exports.rejectRequest = decide('rejected');

/* ---------- Purchase orders ---------- */
exports.listOrders = async (req, res, next) => {
  try {
    const { page, limit, offset } = pageParams(req.query, [], 'created_at');
    const where = []; const params = [];
    if (req.query.status) { params.push(req.query.status); where.push(`po.status = $${params.length}`); }
    if (req.query.supplier_id) { params.push(Number(req.query.supplier_id)); where.push(`po.supplier_id = $${params.length}`); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = (await db.query(`SELECT COUNT(*)::int n FROM purchase_orders po ${w}`, params)).rows[0].n;
    const { rows } = await db.query(
      `SELECT po.*, s.name AS supplier_name FROM purchase_orders po
       JOIN suppliers s ON s.id = po.supplier_id ${w}
       ORDER BY po.created_at DESC LIMIT ${limit} OFFSET ${offset}`, params);
    res.json({ success: true, data: rows, meta: { page, limit, total } });
  } catch (e) { next(e); }
};

exports.getOrder = async (req, res, next) => {
  try {
    const po = (await db.query(
      `SELECT po.*, s.name AS supplier_name FROM purchase_orders po
       JOIN suppliers s ON s.id = po.supplier_id WHERE po.id=$1`, [req.params.id])).rows[0];
    if (!po) throw new HttpError(404, 'Purchase order not found');
    const items = (await db.query(
      `SELECT pi.*, i.name AS item_name, i.unit FROM purchase_order_items pi
       JOIN inventory_items i ON i.id = pi.item_id WHERE pi.po_id=$1 ORDER BY pi.id`, [po.id])).rows;
    const receipts = (await db.query(
      'SELECT * FROM goods_receipts WHERE po_id=$1 ORDER BY created_at', [po.id])).rows;
    res.json({ success: true, data: { ...po, items, receipts } });
  } catch (e) { next(e); }
};

exports.createOrder = async (req, res, next) => {
  try {
    const b = req.body;
    const po = await db.withTransaction(async c => {
      const sup = (await c.query('SELECT is_active FROM suppliers WHERE id=$1', [b.supplier_id])).rows[0];
      if (!sup) throw new HttpError(400, 'Supplier not found');
      if (!sup.is_active) throw new HttpError(400, 'Supplier is deactivated');
      await assertItemsExist(c, b.items.map(i => i.item_id));

      if (b.request_id) {
        const pr = (await c.query('SELECT status FROM purchase_requests WHERE id=$1 FOR UPDATE', [b.request_id])).rows[0];
        if (!pr) throw new HttpError(400, 'Purchase request not found');
        if (pr.status !== 'approved') throw new HttpError(400, 'Purchase request must be approved first');
        await c.query(`UPDATE purchase_requests SET status='ordered' WHERE id=$1`, [b.request_id]);
      }
      const total = calcPoTotal(b.items);
      const o = (await c.query(
        `INSERT INTO purchase_orders (po_no, request_id, supplier_id, expected_date, total, notes, created_by)
         VALUES ('PO-' || to_char(now(),'YYYY') || '-' || lpad(nextval('po_seq')::text, 5, '0'), $1,$2,$3,$4,$5,$6)
         RETURNING *`,
        [b.request_id || null, b.supplier_id, b.expected_date || null, total, b.notes || null, req.user.id])).rows[0];
      for (const i of b.items)
        await c.query(
          'INSERT INTO purchase_order_items (po_id,item_id,quantity_ordered,unit_cost) VALUES ($1,$2,$3,$4)',
          [o.id, i.item_id, i.quantity, i.unit_cost]);
      return o;
    });
    await audit(req, 'CREATE', 'purchase_order', po.id, { po_no: po.po_no, total: po.total });
    res.status(201).json({ success: true, data: po });
  } catch (e) { next(e); }
};

exports.cancelOrder = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `UPDATE purchase_orders SET status='cancelled'
       WHERE id=$1 AND status='issued'
         AND NOT EXISTS (SELECT 1 FROM goods_receipts g WHERE g.po_id = $1) RETURNING *`, [req.params.id]);
    if (!rows[0]) throw new HttpError(400, 'Only issued orders with no goods received can be cancelled');
    await audit(req, 'CANCEL', 'purchase_order', rows[0].id);
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

// Goods received -> stock increases and average cost is recalculated, all in one transaction.
exports.receiveGoods = async (req, res, next) => {
  try {
    const poId = Number(req.params.id);
    const grn = await db.withTransaction(async c => {
      const po = (await c.query('SELECT * FROM purchase_orders WHERE id=$1 FOR UPDATE', [poId])).rows[0];
      if (!po) throw new HttpError(404, 'Purchase order not found');
      if (!['issued', 'partial'].includes(po.status)) throw new HttpError(400, `Cannot receive goods for a ${po.status} order`);

      const g = (await c.query(
        `INSERT INTO goods_receipts (grn_no, po_id, notes, created_by)
         VALUES ('GRN-' || to_char(now(),'YYYY') || '-' || lpad(nextval('grn_seq')::text, 5, '0'), $1,$2,$3)
         RETURNING *`, [poId, req.body.notes || null, req.user.id])).rows[0];

      for (const line of req.body.items) {
        const pi = (await c.query(
          'SELECT * FROM purchase_order_items WHERE id=$1 AND po_id=$2 FOR UPDATE', [line.po_item_id, poId])).rows[0];
        if (!pi) throw new HttpError(400, `Line ${line.po_item_id} does not belong to this order`);
        checkReceiptQty(pi.quantity_ordered, pi.quantity_received, line.quantity);

        await c.query('UPDATE purchase_order_items SET quantity_received = quantity_received + $1 WHERE id=$2',
          [line.quantity, pi.id]);
        await c.query('INSERT INTO goods_receipt_items (receipt_id, po_item_id, quantity) VALUES ($1,$2,$3)',
          [g.id, pi.id, line.quantity]);

        const item = (await c.query('SELECT * FROM inventory_items WHERE id=$1 FOR UPDATE', [pi.item_id])).rows[0];
        const newCost = calcAvgCost(item.quantity_on_hand, item.avg_cost, line.quantity, pi.unit_cost);
        await c.query(
          'UPDATE inventory_items SET quantity_on_hand = quantity_on_hand + $1, avg_cost = $2 WHERE id=$3',
          [line.quantity, newCost, item.id]);
        await c.query(
          `INSERT INTO stock_movements (item_id, type, quantity, unit_cost, ref_type, ref_id, created_by)
           VALUES ($1,'receipt',$2,$3,'goods_receipt',$4,$5)`,
          [item.id, line.quantity, pi.unit_cost, g.id, req.user.id]);
      }

      const open = (await c.query(
        'SELECT COUNT(*)::int n FROM purchase_order_items WHERE po_id=$1 AND quantity_received < quantity_ordered', [poId])).rows[0].n;
      await c.query('UPDATE purchase_orders SET status=$1 WHERE id=$2', [open ? 'partial' : 'received', poId]);
      return g;
    });
    await audit(req, 'RECEIVE_GOODS', 'purchase_order', poId, { grn_no: grn.grn_no });
    res.status(201).json({ success: true, data: grn });
  } catch (e) { next(e); }
};

/* ---------- Supplier invoices ---------- */
exports.listInvoices = async (req, res, next) => {
  try {
    const { page, limit, offset } = pageParams(req.query, [], 'created_at');
    const where = []; const params = [];
    if (req.query.status) { params.push(req.query.status); where.push(`i.status = $${params.length}`); }
    if (req.query.supplier_id) { params.push(Number(req.query.supplier_id)); where.push(`i.supplier_id = $${params.length}`); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = (await db.query(`SELECT COUNT(*)::int n FROM supplier_invoices i ${w}`, params)).rows[0].n;
    const { rows } = await db.query(
      `SELECT i.*, s.name AS supplier_name, po.po_no FROM supplier_invoices i
       JOIN suppliers s ON s.id = i.supplier_id JOIN purchase_orders po ON po.id = i.po_id
       ${w} ORDER BY i.due_date LIMIT ${limit} OFFSET ${offset}`, params);
    res.json({ success: true, data: rows, meta: { page, limit, total } });
  } catch (e) { next(e); }
};

exports.createInvoice = async (req, res, next) => {
  try {
    const b = req.body;
    const po = (await db.query(
      `SELECT po.id, po.status, po.supplier_id, s.payment_terms_days
       FROM purchase_orders po JOIN suppliers s ON s.id = po.supplier_id WHERE po.id=$1`, [b.po_id])).rows[0];
    if (!po) throw new HttpError(400, 'Purchase order not found');
    if (!['partial', 'received'].includes(po.status))
      throw new HttpError(400, 'Supplier invoice can only be booked after goods are received');
    const { rows } = await db.query(
      `INSERT INTO supplier_invoices (po_id, supplier_id, invoice_no, invoice_date, due_date, amount, created_by)
       VALUES ($1,$2,$3,$4::date,($4::date + $5::int),$6,$7) RETURNING *`,
      [po.id, po.supplier_id, b.invoice_no, b.invoice_date, po.payment_terms_days, b.amount, req.user.id]);
    await audit(req, 'CREATE', 'supplier_invoice', rows[0].id, { invoice_no: b.invoice_no, amount: b.amount });
    res.status(201).json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

exports.payInvoice = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `UPDATE supplier_invoices SET status='paid', paid_date=CURRENT_DATE
       WHERE id=$1 AND status='unpaid' RETURNING *`, [req.params.id]);
    if (!rows[0]) throw new HttpError(400, 'Invoice not found or already paid');
    await audit(req, 'PAY', 'supplier_invoice', rows[0].id, { amount: rows[0].amount });
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};
