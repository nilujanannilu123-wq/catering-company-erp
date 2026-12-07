const db = require('../config/db');
const HttpError = require('../utils/httpError');
const { agingBuckets, calcProfitLoss } = require('../services/report.service');

const kuwaitToday = () => new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

function range(req) {
  const today = kuwaitToday();
  const from = req.query.from || today.slice(0, 8) + '01';
  const to = req.query.to || today;
  if (!isDate(from) || !isDate(to)) throw new HttpError(400, 'Use dates in YYYY-MM-DD format');
  if (from > to) throw new HttpError(400, '"from" must not be after "to"');
  return { from, to, today };
}
const num = v => Number(v);

exports.profitLoss = async (req, res, next) => {
  try {
    const { from, to } = range(req);
    const p = [from, to];
    const one = async sql => num((await db.query(sql, p)).rows[0].v);

    const revenue = await one(`SELECT COALESCE(SUM(total),0) v FROM invoices WHERE status<>'void' AND issue_date BETWEEN $1 AND $2`);
    const purchases = await one(`SELECT COALESCE(SUM(amount),0) v FROM supplier_invoices WHERE invoice_date BETWEEN $1 AND $2`);
    const payroll = await one(
      `SELECT COALESCE(SUM(i.net_pay),0) v FROM payroll_items i JOIN payroll_runs r ON r.id=i.run_id
       WHERE r.status IN ('approved','paid') AND make_date(r.year, r.month, 1) BETWEEN $1 AND $2`);
    const byCat = (await db.query(
      `SELECT c.name AS category, SUM(e.amount) AS amount FROM expenses e JOIN expense_categories c ON c.id=e.category_id
       WHERE e.expense_date BETWEEN $1 AND $2 GROUP BY c.name ORDER BY amount DESC`, p)).rows
      .map(r => ({ category: r.category, amount: num(r.amount) }));
    const expenses = Number(byCat.reduce((s, r) => s + Math.round(r.amount * 1000), 0) / 1000);

    const cashIn = await one(`SELECT COALESCE(SUM(amount),0) v FROM payments WHERE paid_at BETWEEN $1 AND $2`);
    const paidSuppliers = await one(`SELECT COALESCE(SUM(amount),0) v FROM supplier_invoices WHERE status='paid' AND paid_date BETWEEN $1 AND $2`);
    const paidPayroll = await one(
      `SELECT COALESCE(SUM(i.net_pay),0) v FROM payroll_items i JOIN payroll_runs r ON r.id=i.run_id
       WHERE r.status='paid' AND r.paid_at BETWEEN $1 AND $2`);
    const cashOut = Number(((Math.round(paidSuppliers * 1000) + Math.round(paidPayroll * 1000) + Math.round(expenses * 1000)) / 1000).toFixed(3));

    res.json({ success: true, data: {
      period: { from, to },
      accrual: { revenue_invoiced: revenue, purchases, payroll, other_expenses: expenses,
                 expenses_by_category: byCat, ...calcProfitLoss({ revenue, purchases, payroll, expenses }) },
      cash: { received_from_customers: cashIn, paid_to_suppliers: paidSuppliers, salaries_paid: paidPayroll,
              other_expenses_paid: expenses, cash_out: cashOut,
              net_cash: Number(((Math.round(cashIn * 1000) - Math.round(cashOut * 1000)) / 1000).toFixed(3)) },
    } });
  } catch (e) { next(e); }
};

exports.sales = async (req, res, next) => {
  try {
    const { from, to } = range(req);
    const unit = req.query.group === 'day' ? 'day' : 'month';
    const p = [from, to];
    const series = (await db.query(
      `SELECT to_char(date_trunc('${unit}', issue_date), 'YYYY-MM-DD') AS period, COUNT(*)::int AS invoices,
              SUM(total) AS invoiced, SUM(amount_paid) AS collected
       FROM invoices WHERE status<>'void' AND issue_date BETWEEN $1 AND $2 GROUP BY 1 ORDER BY 1`, p)).rows;
    const topItems = (await db.query(
      `SELECT oi.item_name AS item, SUM(oi.quantity) AS quantity, SUM(oi.line_total) AS revenue
       FROM invoices i JOIN order_items oi ON oi.order_id = i.order_id
       WHERE i.status<>'void' AND i.issue_date BETWEEN $1 AND $2
       GROUP BY oi.item_name ORDER BY revenue DESC LIMIT 10`, p)).rows;
    const topCustomers = (await db.query(
      `SELECT c.name AS customer, COUNT(*)::int AS invoices, SUM(i.total) AS invoiced
       FROM invoices i JOIN customers c ON c.id = i.customer_id
       WHERE i.status<>'void' AND i.issue_date BETWEEN $1 AND $2
       GROUP BY c.name ORDER BY invoiced DESC LIMIT 10`, p)).rows;
    res.json({ success: true, data: { period: { from, to }, group: unit, series, top_items: topItems, top_customers: topCustomers } });
  } catch (e) { next(e); }
};

exports.receivables = async (req, res, next) => {
  try {
    const { today } = range(req);
    const rows = (await db.query(
      `SELECT i.id, i.invoice_no, c.name AS customer, to_char(i.due_date,'YYYY-MM-DD') AS due_date,
              (i.total - i.amount_paid) AS balance
       FROM invoices i JOIN customers c ON c.id = i.customer_id
       WHERE i.status IN ('unpaid','partial') ORDER BY i.due_date`)).rows;
    res.json({ success: true, data: { as_of: today, aging: agingBuckets(rows, today), invoices: rows } });
  } catch (e) { next(e); }
};

exports.payables = async (req, res, next) => {
  try {
    const { today } = range(req);
    const rows = (await db.query(
      `SELECT i.id, i.invoice_no, s.name AS supplier, to_char(i.due_date,'YYYY-MM-DD') AS due_date, i.amount AS balance
       FROM supplier_invoices i JOIN suppliers s ON s.id = i.supplier_id
       WHERE i.status='unpaid' ORDER BY i.due_date`)).rows;
    res.json({ success: true, data: { as_of: today, aging: agingBuckets(rows, today), invoices: rows } });
  } catch (e) { next(e); }
};

exports.inventoryValuation = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT sku, name, category, unit, quantity_on_hand, avg_cost,
              ROUND(quantity_on_hand * avg_cost, 3) AS value, (quantity_on_hand <= reorder_level) AS is_low
       FROM inventory_items WHERE is_active ORDER BY category NULLS LAST, name`);
    const totalFils = rows.reduce((s, r) => s + Math.round(num(r.value) * 1000), 0);
    res.json({ success: true, data: { total_value: totalFils / 1000, low_stock_count: rows.filter(r => r.is_low).length, items: rows } });
  } catch (e) { next(e); }
};
