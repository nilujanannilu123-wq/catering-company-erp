const db = require('../config/db');

const kuwaitToday = () => new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
const val = async (sql, p = []) => (await db.query(sql, p)).rows[0].v;

// Each role only gets the sections it is allowed to see.
exports.get = async (req, res, next) => {
  try {
    const role = req.user.role;
    const is = (...r) => role === 'Admin' || r.includes(role);
    const today = kuwaitToday();
    const monthStart = today.slice(0, 8) + '01';
    const out = { as_of: today, role };

    if (is('Sales', 'Kitchen', 'Manager', 'Accountant', 'Storekeeper')) {
      const [byStatus, todays, upcoming, low, pendingPR, upcomingList] = await Promise.all([
        db.query(`SELECT status, COUNT(*)::int AS count FROM orders GROUP BY status`),
        val(`SELECT COUNT(*)::int v FROM orders WHERE event_date = $1 AND status <> 'cancelled'`, [today]),
        val(`SELECT COUNT(*)::int v FROM orders WHERE event_date > $1 AND event_date <= ($1::date + 7) AND status NOT IN ('cancelled','delivered')`, [today]),
        val(`SELECT COUNT(*)::int v FROM inventory_items WHERE is_active AND quantity_on_hand <= reorder_level`),
        val(`SELECT COUNT(*)::int v FROM purchase_requests WHERE status='pending'`),
        db.query(
          `SELECT o.id, o.order_no, o.event_date, o.event_time, o.guests, o.status, c.name AS customer
           FROM orders o JOIN customers c ON c.id=o.customer_id
           WHERE o.event_date >= $1 AND o.status NOT IN ('cancelled','delivered')
           ORDER BY o.event_date, o.event_time NULLS LAST LIMIT 8`, [today]),
      ]);
      out.operations = { orders_by_status: byStatus.rows, events_today: todays, events_next_7_days: upcoming,
        low_stock_items: low, pending_purchase_requests: pendingPR, upcoming_events: upcomingList.rows };
    }

    if (is('Accountant', 'Manager')) {
      const [invoiced, collected, outstanding, overdue, trend] = await Promise.all([
        val(`SELECT COALESCE(SUM(total),0) v FROM invoices WHERE status<>'void' AND issue_date >= $1`, [monthStart]),
        val(`SELECT COALESCE(SUM(amount),0) v FROM payments WHERE paid_at >= $1`, [monthStart]),
        val(`SELECT COALESCE(SUM(total - amount_paid),0) v FROM invoices WHERE status IN ('unpaid','partial')`),
        val(`SELECT COUNT(*)::int v FROM invoices WHERE status IN ('unpaid','partial') AND due_date < CURRENT_DATE`),
        db.query(
          `SELECT to_char(date_trunc('month', issue_date),'YYYY-MM') AS month, SUM(total) AS invoiced
           FROM invoices WHERE status<>'void' AND issue_date >= (date_trunc('month', $1::date) - interval '5 months')
           GROUP BY 1 ORDER BY 1`, [today]),
      ]);
      out.finance = { month_invoiced: Number(invoiced), month_collected: Number(collected),
        outstanding_receivables: Number(outstanding), overdue_invoices: overdue,
        monthly_revenue_last_6: trend.rows.map(r => ({ month: r.month, invoiced: Number(r.invoiced) })) };
    }

    if (is('HR', 'Manager')) {
      const [active, absentToday, depts] = await Promise.all([
        val(`SELECT COUNT(*)::int v FROM employees WHERE status='active'`),
        val(`SELECT COUNT(*)::int v FROM attendance WHERE work_date = $1 AND status='absent'`, [today]),
        db.query(`SELECT COALESCE(d.name,'Unassigned') AS department, COUNT(*)::int AS employees
                  FROM employees e LEFT JOIN departments d ON d.id=e.department_id
                  WHERE e.status='active' GROUP BY 1 ORDER BY 2 DESC`),
      ]);
      out.hr = { active_employees: active, absent_today: absentToday, by_department: depts.rows };
    }

    res.json({ success: true, data: out });
  } catch (e) { next(e); }
};
