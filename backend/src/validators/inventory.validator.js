const { z } = require('zod');
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const qty = z.coerce.number().positive().max(10000000);
const money = z.coerce.number().min(0).max(9999999);
const id = z.coerce.number().int().positive();

const supplierCreate = z.object({
  name: z.string().trim().min(2).max(150),
  contact_person: z.string().max(120).optional().nullable(),
  email: z.string().email().optional().nullable(),
  phone: z.string().max(30).optional().nullable(),
  address: z.string().max(500).optional().nullable(),
  payment_terms_days: z.coerce.number().int().min(0).max(365).default(30),
  is_active: z.boolean().optional(),
});
const supplierUpdate = supplierCreate.partial();

const itemCreate = z.object({
  sku: z.string().trim().max(30).optional(),
  name: z.string().trim().min(2).max(150),
  category: z.string().max(80).optional().nullable(),
  unit: z.string().trim().min(1).max(20).default('kg'),
  reorder_level: money.default(0),
  is_active: z.boolean().optional(),
});
const itemUpdate = itemCreate.omit({ sku: true }).partial();

const movementSchema = z.object({
  item_id: id,
  type: z.enum(['usage', 'adjustment']),
  quantity: z.coerce.number().refine(n => n !== 0, 'Quantity cannot be zero'),
  notes: z.string().max(500).optional().nullable(),
}).refine(m => m.type !== 'usage' || m.quantity > 0, {
  message: 'Usage quantity must be positive', path: ['quantity'] });

const requestSchema = z.object({
  notes: z.string().max(500).optional().nullable(),
  items: z.array(z.object({ item_id: id, quantity: qty })).min(1, 'Add at least one item'),
});

const poSchema = z.object({
  supplier_id: id,
  request_id: id.optional().nullable(),
  expected_date: date.optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
  items: z.array(z.object({ item_id: id, quantity: qty, unit_cost: money })).min(1, 'Add at least one item'),
});

const receiptSchema = z.object({
  notes: z.string().max(500).optional().nullable(),
  items: z.array(z.object({ po_item_id: id, quantity: qty })).min(1),
});

const invoiceSchema = z.object({
  po_id: id,
  invoice_no: z.string().trim().min(1).max(50),
  invoice_date: date,
  amount: z.coerce.number().positive().max(9999999),
});

module.exports = { supplierCreate, supplierUpdate, itemCreate, itemUpdate, movementSchema,
                   requestSchema, poSchema, receiptSchema, invoiceSchema };
