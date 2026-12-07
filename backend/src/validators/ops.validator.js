const { z } = require('zod');
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const id = z.coerce.number().int().positive();

const recipeSchema = z.object({
  yield_portions: z.coerce.number().positive().max(100000).default(1),
  notes: z.string().max(1000).optional().nullable(),
  ingredients: z.array(z.object({
    inventory_item_id: id,
    quantity: z.coerce.number().positive().max(10000000),
  })).min(1, 'Add at least one ingredient'),
}).refine(r => new Set(r.ingredients.map(i => i.inventory_item_id)).size === r.ingredients.length,
  { message: 'Each ingredient can appear only once', path: ['ingredients'] });

const vehicleCreate = z.object({
  plate_no: z.string().trim().min(2).max(20).toUpperCase(),
  type: z.string().trim().max(40).default('van'),
  model: z.string().max(80).optional().nullable(),
  status: z.enum(['available', 'maintenance']).optional(),
  is_active: z.boolean().optional(),
});
const vehicleUpdate = vehicleCreate.partial();

const deliverySchedule = z.object({
  order_id: id, vehicle_id: id, driver_id: id,
  scheduled_at: z.string().datetime({ offset: true }),
  notes: z.string().max(500).optional().nullable(),
});
const deliveryNotes = z.object({ notes: z.string().max(500).optional().nullable() });

const invoiceCreate = z.object({
  order_id: id,
  due_days: z.coerce.number().int().min(0).max(365).optional(),
  notes: z.string().max(500).optional().nullable(),
});
const paymentSchema = z.object({
  amount: z.coerce.number().positive().max(9999999),
  method: z.enum(['cash', 'card', 'knet', 'bank_transfer', 'cheque']),
  paid_at: date.optional(),
  reference: z.string().max(80).optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

module.exports = { recipeSchema, vehicleCreate, vehicleUpdate, deliverySchedule,
                   deliveryNotes, invoiceCreate, paymentSchema };
