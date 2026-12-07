const db = require('../config/db');
const HttpError = require('../utils/httpError');
const audit = require('../utils/audit');
const { pageParams } = require('../utils/pagination');

const FIELDS = ['emp_code','name','email','phone','department_id','designation',
                'branch_id','hire_date','basic_salary','allowances','status'];
const SORTABLE = ['emp_code','name','hire_date','basic_salary','status'];

exports.list = async (req, res, next) => {
  try {
    const { page, limit, offset, sort, dir } = pageParams(req.query, SORTABLE, 'emp_code');
    const where = []; const params = [];
    if (req.query.q) {
      params.push(`%${req.query.q}%`);
      where.push(`(e.name ILIKE $${params.length} OR e.emp_code ILIKE $${params.length} OR e.phone ILIKE $${params.length})`);
    }
    if (req.query.status) { params.push(req.query.status); where.push(`e.status = $${params.length}`); }
    if (req.query.department_id) { params.push(Number(req.query.department_id)); where.push(`e.department_id = $${params.length}`); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';

    const total = (await db.query(`SELECT COUNT(*)::int AS n FROM employees e ${w}`, params)).rows[0].n;
    const { rows } = await db.query(
      `SELECT e.*, d.name AS department
       FROM employees e LEFT JOIN departments d ON d.id = e.department_id
       ${w} ORDER BY e.${sort} ${dir} LIMIT ${limit} OFFSET ${offset}`, params);
    res.json({ success: true, data: rows, meta: { page, limit, total } });
  } catch (e) { next(e); }
};

exports.get = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT e.*, d.name AS department FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id WHERE e.id = $1`, [req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Employee not found');
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

exports.create = async (req, res, next) => {
  try {
    const keys = FIELDS.filter(k => req.body[k] !== undefined);
    const { rows } = await db.query(
      `INSERT INTO employees (${keys.join(',')})
       VALUES (${keys.map((_, i) => '$' + (i + 1)).join(',')}) RETURNING *`,
      keys.map(k => req.body[k]));
    await audit(req, 'CREATE', 'employee', rows[0].id, { emp_code: rows[0].emp_code });
    res.status(201).json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

exports.update = async (req, res, next) => {
  try {
    const keys = FIELDS.filter(k => req.body[k] !== undefined);
    if (!keys.length) throw new HttpError(400, 'Nothing to update');
    const sets = keys.map((k, i) => `${k} = $${i + 1}`).join(', ');
    const { rows } = await db.query(
      `UPDATE employees SET ${sets}, updated_at = now() WHERE id = $${keys.length + 1} RETURNING *`,
      [...keys.map(k => req.body[k]), req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Employee not found');
    await audit(req, 'UPDATE', 'employee', rows[0].id, { fields: keys });
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};

// Soft delete: payroll and attendance history must stay intact.
exports.remove = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `UPDATE employees SET status='terminated', updated_at=now() WHERE id=$1 RETURNING id`, [req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Employee not found');
    await audit(req, 'TERMINATE', 'employee', rows[0].id);
    res.json({ success: true, message: 'Employee marked as terminated' });
  } catch (e) { next(e); }
};

exports.listDepartments = async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT * FROM departments ORDER BY name');
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
};

exports.createDepartment = async (req, res, next) => {
  try {
    const { rows } = await db.query('INSERT INTO departments(name) VALUES ($1) RETURNING *', [req.body.name]);
    await audit(req, 'CREATE', 'department', rows[0].id);
    res.status(201).json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};
