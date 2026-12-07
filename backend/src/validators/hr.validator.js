const { z } = require('zod');
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');
const money = z.coerce.number().min(0).max(9999999);

const employeeCreate = z.object({
  emp_code: z.string().trim().min(1).max(30),
  name: z.string().trim().min(2).max(120),
  email: z.string().email().optional().nullable(),
  phone: z.string().max(30).optional().nullable(),
  department_id: z.coerce.number().int().positive().optional().nullable(),
  designation: z.string().max(100).optional().nullable(),
  branch_id: z.coerce.number().int().positive().optional().nullable(),
  hire_date: date,
  basic_salary: money,
  allowances: money.default(0),
  status: z.enum(['active', 'inactive', 'terminated']).default('active'),
});
const employeeUpdate = employeeCreate.partial();

const departmentSchema = z.object({ name: z.string().trim().min(2).max(100) });

const attendanceSchema = z.object({
  employee_id: z.coerce.number().int().positive(),
  work_date: date,
  check_in: time.optional().nullable(),
  check_out: time.optional().nullable(),
  status: z.enum(['present', 'absent', 'late', 'leave', 'holiday']).default('present'),
  notes: z.string().max(500).optional().nullable(),
});

const payrollRunSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
});
const payrollItemSchema = z.object({ other_deductions: money });

module.exports = { employeeCreate, employeeUpdate, departmentSchema,
                   attendanceSchema, payrollRunSchema, payrollItemSchema };
