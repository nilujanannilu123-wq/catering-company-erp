const db = require('../config/db');
const HttpError = require('../utils/httpError');
const audit = require('../utils/audit');
const { calcPayslip, WORKING_DAYS } = require('../services/payroll.service');

exports.listRuns = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT r.*, COUNT(i.id)::int AS employees, COALESCE(SUM(i.net_pay),0) AS total_net
       FROM payroll_runs r LEFT JOIN payroll_items i ON i.run_id = r.id
       GROUP BY r.id ORDER BY r.year DESC, r.month DESC`);
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
};

exports.getRun = async (req, res, next) => {
  try {
    const run = (await db.query('SELECT * FROM payroll_runs WHERE id=$1', [req.params.id])).rows[0];
    if (!run) throw new HttpError(404, 'Payroll run not found');
    const items = (await db.query(
      `SELECT i.*, e.name AS employee_name, e.emp_code
       FROM payroll_items i JOIN employees e ON e.id = i.employee_id
       WHERE i.run_id = $1 ORDER BY e.emp_code`, [run.id])).rows;
    res.json({ success: true, data: { ...run, items } });
  } catch (e) { next(e); }
};

// Generates a draft payroll for a month from employee + attendance data.
exports.generate = async (req, res, next) => {
  try {
    const { month, year } = req.body;
    const start = `${year}-${String(month).padStart(2, '0')}-01`;
    const end = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`;

    const run = await db.withTransaction(async c => {
      const exists = await c.query('SELECT 1 FROM payroll_runs WHERE year=$1 AND month=$2', [year, month]);
      if (exists.rows[0]) throw new HttpError(409, 'Payroll for this month already exists');

      const r = (await c.query(
        'INSERT INTO payroll_runs(month, year, created_by) VALUES ($1,$2,$3) RETURNING *',
        [month, year, req.user.id])).rows[0];

      const emps = (await c.query(
        `SELECT id, basic_salary, allowances FROM employees
         WHERE status='active' AND hire_date < $1`, [end])).rows;
      if (!emps.length) throw new HttpError(400, 'No active employees for this period');

      const att = (await c.query(
        `SELECT employee_id,
           COUNT(*) FILTER (WHERE status='absent')::int AS absent_days,
           COUNT(*) FILTER (WHERE status IN ('present','late'))::int AS present_days,
           COALESCE(SUM(GREATEST(hours_worked - 8, 0)) FILTER (WHERE status IN ('present','late')), 0) AS ot_hours
         FROM attendance WHERE work_date >= $1 AND work_date < $2 GROUP BY employee_id`,
        [start, end])).rows;
      const byEmp = Object.fromEntries(att.map(a => [a.employee_id, a]));

      for (const e of emps) {
        const a = byEmp[e.id] || { absent_days: 0, present_days: 0, ot_hours: 0 };
        const p = calcPayslip({
          basic: Number(e.basic_salary), allowances: Number(e.allowances),
          absentDays: a.absent_days, overtimeHours: Number(a.ot_hours),
        });
        await c.query(
          `INSERT INTO payroll_items (run_id, employee_id, working_days, present_days, absent_days,
             basic, allowances, overtime_hours, overtime_pay, absence_deduction, other_deductions, net_pay)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [r.id, e.id, WORKING_DAYS, a.present_days, a.absent_days, p.basic, p.allowances,
           Number(a.ot_hours), p.overtime_pay, p.absence_deduction, 0, p.net_pay]);
      }
      return r;
    });
    await audit(req, 'GENERATE_PAYROLL', 'payroll_run', run.id, { month, year });
    res.status(201).json({ success: true, data: run });
  } catch (e) { next(e); }
};

// Edit manual deductions on a draft payslip; backend recalculates net pay.
exports.updateItem = async (req, res, next) => {
  try {
    const row = (await db.query(
      `SELECT i.*, r.status FROM payroll_items i JOIN payroll_runs r ON r.id = i.run_id
       WHERE i.id=$1`, [req.params.itemId])).rows[0];
    if (!row) throw new HttpError(404, 'Payroll item not found');
    if (row.status !== 'draft') throw new HttpError(400, 'Only draft payroll can be edited');

    const p = calcPayslip({
      basic: Number(row.basic), allowances: Number(row.allowances),
      absentDays: row.absent_days, overtimeHours: Number(row.overtime_hours),
      otherDeductions: req.body.other_deductions, workingDays: row.working_days,
    });
    const { rows } = await db.query(
      'UPDATE payroll_items SET other_deductions=$1, net_pay=$2 WHERE id=$3 RETURNING *',
      [p.other_deductions, p.net_pay, row.id]);
    await audit(req, 'EDIT_PAYSLIP', 'payroll_item', row.id, { other_deductions: p.other_deductions });
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

const transition = (from, to, action) => async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `UPDATE payroll_runs SET status=$1, paid_at = CASE WHEN $4::boolean THEN CURRENT_DATE ELSE paid_at END
       WHERE id=$2 AND status=$3 RETURNING *`, [to, req.params.id, from, to === 'paid']);
    if (!rows[0]) throw new HttpError(400, `Payroll must be "${from}" to ${action}`);
    await audit(req, action.toUpperCase(), 'payroll_run', rows[0].id);
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};
exports.approve = transition('draft', 'approved', 'approve');
exports.markPaid = transition('approved', 'paid', 'pay');
