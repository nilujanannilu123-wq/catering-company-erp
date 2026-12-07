const { z } = require('zod');
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');
const money = z.coerce.number().min(0).max(9999999);

const customerCreate = z.object({
  name: z.string().trim().min(2).max(150),
  type: z.enum(['individual', 'corporate']).default('individual'),
  email: z.string().email().optional().nullable(),
  phone: z.string().trim().min(5).max(30),
  address: z.string().max(500).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  is_active: z.boolean().optional(),
});
const customerUpdate = customerCreate.partial();

const categorySchema = z.object({ name: z.string().trim().min(2).max(100) });

const menuItemCreate = z.object({
  category_id: z.coerce.number().int().positive().optional().nullable(),
  name: z.string().trim().min(2).max(150),
  description: z.string().max(500).optional().nullable(),
  unit: z.string().trim().max(30).default('portion'),
  unit_price: money,
  cost_price: money.default(0),
  is_available: z.boolean().optional(),
});
const menuItemUpdate = menuItemCreate.partial();

const orderBase = z.object({
  customer_id: z.coerce.number().int().positive(),
  branch_id: z.coerce.number().int().positive().optional().nullable(),
  event_date: date,
  event_time: time.optional().nullable(),
  venue: z.string().trim().min(2).max(500),
  guests: z.coerce.number().int().positive().max(100000),
  discount: money.default(0),
  notes: z.string().max(1000).optional().nullable(),
  items: z.array(z.object({
    menu_item_id: z.coerce.number().int().positive(),
    quantity: z.coerce.number().positive().max(100000),
  })).min(1, 'Add at least one menu item'),
});
const orderCreate = orderBase;
const orderUpdate = orderBase;
const statusSchema = z.object({
  status: z.enum(['confirmed', 'preparing', 'ready', 'delivered', 'cancelled']),
});

module.exports = { customerCreate, customerUpdate, categorySchema, menuItemCreate,
                   menuItemUpdate, orderCreate, orderUpdate, statusSchema };
