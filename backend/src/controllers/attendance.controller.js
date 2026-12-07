const db = require('../config/db');
const audit = require('../utils/audit');
const HttpError = require('../utils/httpError');

function hoursBetween(inT, outT) {
  const [ih, im] = inT.split(':').map(Number);
  const [oh, om] = outT.split(':').map(Number);
  let mins = (oh * 60 + om) - (ih * 60 + im);
  if (mins < 0) mins += 24 * 60; // overnight shift
  return Number((mins / 60).toFixed(2));
}

exports.list = async (req, res, next) => {
  try {
    const where = []; const params = [];
    if (req.query.date) { params.push(req.query.date); where.push(`a.work_date = $${params.length}`); }
    if (req.query.employee_id) { params.push(Number(req.query.employee_id)); where.push(`a.employee_id = $${params.length}`); }
    if (req.query.month && req.query.year) {
      const y = Number(req.query.year), m = Number(req.query.month);
      const start = `${y}-${String(m).padStart(2, '0')}-01`;
      const end = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
      params.push(start, end);
      where.push(`a.work_date >= $${params.length - 1} AND a.work_date < $${params.length}`);
    }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const { rows } = await db.query(
      `SELECT a.*, e.name AS employee_name, e.emp_code
       FROM attendance a JOIN employees e ON e.id = a.employee_id
       ${w} ORDER BY a.work_date DESC, e.name LIMIT 500`, params);
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
};

// Create or update the record for (employee, date).
exports.mark = async (req, res, next) => {
  try {
    const b = req.body;
    const worked = ['present', 'late'].includes(b.status);
    const checkIn = worked ? b.check_in || null : null;
    const checkOut = worked ? b.check_out || null : null;
    const hours = checkIn && checkOut ? hoursBetween(checkIn, checkOut) : 0;

    const emp = await db.query('SELECT status FROM employees WHERE id=$1', [b.employee_id]);
    if (!emp.rows[0]) throw new HttpError(404, 'Employee not found');
    if (emp.rows[0].status !== 'active') throw new HttpError(400, 'Employee is not active');

    const { rows } = await db.query(
      `INSERT INTO attendance (employee_id, work_date, check_in, check_out, status, hours_worked, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (employee_id, work_date) DO UPDATE SET
         check_in=EXCLUDED.check_in, check_out=EXCLUDED.check_out, status=EXCLUDED.status,
         hours_worked=EXCLUDED.hours_worked, notes=EXCLUDED.notes
       RETURNING *`,
      [b.employee_id, b.work_date, checkIn, checkOut, b.status, hours, b.notes || null]);
    await audit(req, 'MARK_ATTENDANCE', 'attendance', rows[0].id, { date: b.work_date, status: b.status });
    res.json({ success: true, data: rows[0] });
  } catch (e) { next(e); }
};
