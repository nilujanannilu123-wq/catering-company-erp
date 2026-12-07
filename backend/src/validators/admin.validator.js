const { z } = require('zod');
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const id = z.coerce.number().int().positive();

const branchCreate = z.object({
  code: z.string().trim().min(2).max(20).toUpperCase(),
  name: z.string().trim().min(2).max(120),
  address: z.string().max(300).optional().nullable(),
  phone: z.string().max(30).optional().nullable(),
  is_active: z.boolean().optional(),
});
const branchUpdate = branchCreate.partial();

const password = z.string().min(8, 'At least 8 characters').max(100)
  .regex(/[A-Za-z]/, 'Must contain a letter').regex(/\d/, 'Must contain a number');

const userCreate = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().email().toLowerCase(),
  password,
  role: z.string().trim().min(2).max(50),
  branch_id: id.optional().nullable(),
});
const userUpdate = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  role: z.string().trim().min(2).max(50).optional(),
  branch_id: id.optional().nullable(),
  is_active: z.boolean().optional(),
});
const resetPassword = z.object({ newPassword: password });

const settingsSchema = z.record(z.any());

const categorySchema = z.object({ name: z.string().trim().min(2).max(80) });
const expenseCreate = z.object({
  category_id: id,
  expense_date: date,
  amount: z.coerce.number().positive().max(9999999),
  description: z.string().trim().min(2).max(500),
  payee: z.string().max(150).optional().nullable(),
  payment_method: z.enum(['cash', 'card', 'knet', 'bank_transfer', 'cheque']).default('cash'),
  reference: z.string().max(80).optional().nullable(),
  branch_id: id.optional().nullable(),
});
const expenseUpdate = expenseCreate.partial();

module.exports = { branchCreate, branchUpdate, userCreate, userUpdate, resetPassword,
                   settingsSchema, categorySchema, expenseCreate, expenseUpdate };
