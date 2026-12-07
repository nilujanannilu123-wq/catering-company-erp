/*
 * End-to-end test of the whole ERP through its HTTP API, using a REAL running server and a REAL PostgreSQL.
 *
 *   1. Create an EMPTY test database, put its URL in a .env used only for testing, then:
 *        npm run migrate && npm run seed
 *        LOGIN_RATE_LIMIT=1000 npm start          (leave it running)
 *   2. In another terminal (in backend/):
 *        ALLOW_E2E=yes E2E_ADMIN_EMAIL=admin@caterpro.local E2E_ADMIN_PASSWORD='<seed password>' npm run test:e2e
 *
 * It writes data (users, orders, invoices ...). NEVER point it at your live database.
 * Names are unique per run, so it can be re-run on the same test database.
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

if (process.env.ALLOW_E2E !== 'yes') {
  console.error('Refusing to run: this test writes data. Set ALLOW_E2E=yes and use a TEST database only.');
  process.exit(1);
}
const BASE = process.env.E2E_BASE_URL || 'http://localhost:4000';
const ADMIN = { email: process.env.E2E_ADMIN_EMAIL || 'admin@caterpro.local', password: process.env.E2E_ADMIN_PASSWORD };
if (!ADMIN.password) { console.error('Set E2E_ADMIN_PASSWORD'); process.exit(1); }

const RUN = Date.now().toString(36);
const PASSWORD = 'E2eTest#1234';
const kuwaitDate = (plusDays = 0) => new Date(Date.now() + 3 * 3600e3 + plusDays * 86400e3).toISOString().slice(0, 10);
const num = v => Number(v);

class Client {
  constructor(name) { this.name = name; this.cookie = ''; }
  async req(method, path, body) {
    const res = await fetch(BASE + '/api' + path, {
      method, headers: { 'Content-Type': 'application/json', ...(this.cookie ? { Cookie: this.cookie } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const tok = (res.headers.getSetCookie ? res.headers.getSetCookie() : []).map(s => s.split(';')[0]).find(s => s.startsWith('token='));
    if (tok !== undefined) this.cookie = tok;
    let json = null; try { json = await res.json(); } catch { /* empty */ }
    return { status: res.status, body: json, data: json && json.data, message: json && json.message };
  }
  get(p) { return this.req('GET', p); } post(p, b = {}) { return this.req('POST', p, b); }
  put(p, b) { return this.req('PUT', p, b); } patch(p, b) { return this.req('PATCH', p, b); } del(p) { return this.req('DELETE', p); }
}
function status(res, expected, label) {
  assert.equal(res.status, expected, `${label}: expected HTTP ${expected}, got ${res.status} – ${JSON.stringify(res.body)}`);
  return res;
}

const S = {};                        // shared state between steps
const c = {};                        // clients by role
const ROLES = ['Manager', 'HR', 'Accountant', 'Sales', 'Kitchen', 'Storekeeper'];

describe('CATERPRO ERP end-to-end', { concurrency: false }, () => {

  describe('authentication & users', () => {
    it('rejects anonymous requests and wrong passwords', async () => {
      const anon = new Client('anon');
      status(await anon.get('/employees'), 401, 'anonymous employees');
      status(await anon.post('/auth/login', { email: ADMIN.email, password: 'definitely-wrong' }), 401, 'wrong password');
    });

    it('admin signs in', async () => {
      c.admin = new Client('admin');
      const r = status(await c.admin.post('/auth/login', ADMIN), 200, 'admin login');
      assert.equal(r.data.role, 'Admin');
      assert.equal((await c.admin.get('/auth/me')).data.role, 'Admin');
    });

    it('admin creates one user per role; weak password and duplicate email are refused', async () => {
      status(await c.admin.post('/users', { name: 'Weak', email: `weak.${RUN}@e2e.test`, password: 'abc', role: 'Sales' }), 400, 'weak password');
      for (const role of ROLES) {
        const email = `${role.toLowerCase()}.${RUN}@e2e.test`;
        const r = status(await c.admin.post('/users', { name: `E2E ${role}`, email, password: PASSWORD, role }), 201, `create ${role}`);
        S[role] = r.data;
        c[role] = new Client(role);
        status(await c[role].post('/auth/login', { email, password: PASSWORD }), 200, `login ${role}`);
      }
      status(await c.admin.post('/users', { name: 'Dup', email: `sales.${RUN}@e2e.test`, password: PASSWORD, role: 'Sales' }), 409, 'duplicate email');
    });

    it('only admin manages users; nobody can lock out the admin', async () => {
      status(await c.Manager.get('/users'), 403, 'manager lists users');
      const me = (await c.admin.get('/auth/me')).data;
      status(await c.admin.put(`/users/${me.id}`, { is_active: false }), 400, 'admin deactivates self');
      status(await c.admin.put(`/users/${me.id}`, { role: 'Manager' }), 400, 'admin demotes self');
    });

    it('a deactivated user is locked out immediately', async () => {
      const tmp = await c.admin.post('/users', { name: 'Temp', email: `temp.${RUN}@e2e.test`, password: PASSWORD, role: 'Sales' });
      const tc = new Client('temp'); status(await tc.post('/auth/login', { email: `temp.${RUN}@e2e.test`, password: PASSWORD }), 200, 'temp login');
      status(await tc.get('/customers'), 200, 'temp works');
      status(await c.admin.put(`/users/${tmp.data.id}`, { is_active: false }), 200, 'deactivate');
      status(await tc.get('/customers'), 401, 'temp locked out');
    });

    it('settings: manager can read but not change, admin changes with validation', async () => {
      status(await c.Manager.get('/settings'), 200, 'manager reads settings');
      status(await c.Manager.put('/settings', { currency: 'KWD' }), 403, 'manager writes settings');
      status(await c.admin.put('/settings', { invoice_due_days: -1 }), 400, 'bad due days');
      status(await c.admin.put('/settings', { jwt_secret: 'x' }), 400, 'unknown key');
      status(await c.admin.put('/settings', { invoice_due_days: 15 }), 200, 'valid settings');
    });
  });

  describe('HR: employees, attendance, payroll', () => {
    it('HR creates department and employees (driver + salaried worker)', async () => {
      S.dept = status(await c.HR.post('/departments', { name: `Kitchen ${RUN}` }), 201, 'department').data;
      S.emp = status(await c.HR.post('/employees', { emp_code: `E${RUN}1`, name: 'E2E Worker', hire_date: kuwaitDate(), basic_salary: 300, allowances: 100, department_id: S.dept.id }), 201, 'employee').data;
      S.driver = status(await c.HR.post('/employees', { emp_code: `E${RUN}2`, name: 'E2E Driver', hire_date: kuwaitDate(), basic_salary: 250 }), 201, 'driver').data;
      status(await c.HR.post('/employees', { emp_code: `E${RUN}1`, name: 'Dup code', hire_date: kuwaitDate(), basic_salary: 1 }), 409, 'duplicate code');
      status(await c.Sales.post('/employees', { emp_code: `X${RUN}`, name: 'Nope', hire_date: kuwaitDate(), basic_salary: 1 }), 403, 'sales creates employee');
      status(await c.HR.post('/employees', { emp_code: `Y${RUN}`, name: 'Bad', hire_date: '2026-13-45x', basic_salary: -5 }), 400, 'invalid employee');
    });

    it('attendance computes hours; payroll is calculated by the backend', async () => {
      let year, month, run;
      for (let i = 0; i < 6 && !run; i++) {                           // far-future month so reruns do not collide with real data
        year = 2050 + Math.floor(Math.random() * 40); month = 1 + Math.floor(Math.random() * 12);
        const mm = String(month).padStart(2, '0');
        for (const [d, st, ci, co] of [['02', 'absent'], ['03', 'absent'], ['04', 'present', '08:00', '18:00']])
          status(await c.HR.post('/attendance', { employee_id: S.emp.id, work_date: `${year}-${mm}-${d}`, status: st, check_in: ci, check_out: co }), 200, 'attendance');
        const r = await c.HR.post('/payroll/runs', { month, year });
        if (r.status === 201) run = r.data; else assert.equal(r.status, 409, 'payroll generate');
      }
      assert.ok(run, 'payroll run created');
      S.run = run;
      const full = status(await c.HR.get(`/payroll/runs/${run.id}`), 200, 'payroll detail').data;
      const item = full.items.find(i => i.employee_id === S.emp.id);
      assert.equal(item.absent_days, 2); assert.equal(item.present_days, 1);
      assert.equal(num(item.overtime_hours), 2);
      assert.equal(num(item.absence_deduction), 30.769);
      assert.equal(num(item.overtime_pay), 3.606);
      assert.equal(num(item.net_pay), 372.837);
      S.payItem = item;
      status(await c.HR.post('/payroll/runs', { month, year }), 409, 'duplicate payroll');
    });

    it('payroll workflow: edit deductions -> approve -> locked -> paid', async () => {
      const p = status(await c.HR.patch(`/payroll/items/${S.payItem.id}`, { other_deductions: 10 }), 200, 'deduction').data;
      assert.equal(num(p.net_pay), 362.837);
      status(await c.HR.post(`/payroll/runs/${S.run.id}/approve`), 403, 'HR approves own payroll');
      status(await c.Accountant.post(`/payroll/runs/${S.run.id}/approve`), 200, 'approve');
      status(await c.HR.patch(`/payroll/items/${S.payItem.id}`, { other_deductions: 0 }), 400, 'edit after approval');
      status(await c.Accountant.post(`/payroll/runs/${S.run.id}/pay`), 200, 'pay');
      status(await c.Accountant.post(`/payroll/runs/${S.run.id}/pay`), 400, 'pay twice');
    });
  });

  describe('inventory, suppliers and purchasing', () => {
    it('master data: customer, menu, inventory items, supplier, recipe', async () => {
      S.customer = status(await c.Sales.post('/customers', { name: `E2E Customer ${RUN}`, phone: '55512345', type: 'corporate' }), 201, 'customer').data;
      assert.match(S.customer.code, /^CUS-\d{5}$/);
      const cat = status(await c.Manager.post('/menu/categories', { name: `Main ${RUN}` }), 201, 'category').data;
      S.menu = status(await c.Manager.post('/menu/items', { name: `Biryani ${RUN}`, category_id: cat.id, unit_price: 3, cost_price: 1.2 }), 201, 'menu item').data;
      status(await c.Sales.post('/menu/items', { name: 'Nope', unit_price: 1 }), 403, 'sales edits menu');
      S.rice = status(await c.Storekeeper.post('/inventory/items', { name: `Rice ${RUN}`, unit: 'kg', reorder_level: 10 }), 201, 'rice').data;
      S.chicken = status(await c.Storekeeper.post('/inventory/items', { name: `Chicken ${RUN}`, unit: 'kg', reorder_level: 5 }), 201, 'chicken').data;
      S.supplier = status(await c.Storekeeper.post('/suppliers', { name: `Fresh Foods ${RUN}`, payment_terms_days: 30 }), 201, 'supplier').data;
      status(await c.Kitchen.put(`/kitchen/recipes/${S.menu.id}`, { yield_portions: 10, ingredients: [
        { inventory_item_id: S.rice.id, quantity: 5 }, { inventory_item_id: S.chicken.id, quantity: 2 }] }), 200, 'recipe');
      status(await c.Kitchen.put(`/kitchen/recipes/${S.menu.id}`, { yield_portions: 10, ingredients: [
        { inventory_item_id: S.rice.id, quantity: 5 }, { inventory_item_id: S.rice.id, quantity: 1 }] }), 400, 'duplicate ingredient');
    });

    it('stock cannot be edited directly or driven below zero', async () => {
      status(await c.Storekeeper.post('/inventory/movements', { item_id: S.rice.id, type: 'usage', quantity: 1 }), 400, 'usage with no stock');
      status(await c.Storekeeper.post('/inventory/movements', { item_id: S.rice.id, type: 'adjustment', quantity: 5 }), 400, 'adjustment needs a reason');
      const r = (await c.Storekeeper.put(`/inventory/items/${S.rice.id}`, { quantity_on_hand: 999 }));
      assert.ok(r.status === 400 || (await c.Storekeeper.get(`/inventory/items/${S.rice.id}`)).data.quantity_on_hand === '0.000', 'quantity_on_hand is not editable');
    });

    it('purchase request needs a different person to approve it', async () => {
      S.pr = status(await c.Storekeeper.post('/purchase/requests', { notes: 'e2e', items: [{ item_id: S.rice.id, quantity: 200 }, { item_id: S.chicken.id, quantity: 50 }] }), 201, 'request').data;
      status(await c.Storekeeper.post(`/purchase/requests/${S.pr.id}/approve`), 403, 'storekeeper approves');
      status(await c.Manager.post(`/purchase/requests/${S.pr.id}/approve`), 200, 'manager approves');
      status(await c.Manager.post(`/purchase/requests/${S.pr.id}/approve`), 400, 'approve twice');
      const own = status(await c.Manager.post('/purchase/requests', { items: [{ item_id: S.rice.id, quantity: 1 }] }), 201, 'manager request').data;
      status(await c.Manager.post(`/purchase/requests/${own.id}/approve`), 403, 'approve own request');
    });

    it('PO from the approved request; partial receipts, no over-receipt, stock + average cost update', async () => {
      const po = status(await c.Storekeeper.post('/purchase/orders', { supplier_id: S.supplier.id, request_id: S.pr.id,
        items: [{ item_id: S.rice.id, quantity: 100, unit_cost: 1 }, { item_id: S.chicken.id, quantity: 50, unit_cost: 4 }] }), 201, 'PO').data;
      assert.equal(num(po.total), 300);
      S.po = po;
      status(await c.Storekeeper.post('/purchase/orders', { supplier_id: S.supplier.id, request_id: S.pr.id, items: [{ item_id: S.rice.id, quantity: 1, unit_cost: 1 }] }), 400, 'request used twice');
      const items = (await c.Storekeeper.get(`/purchase/orders/${po.id}`)).data.items;
      const riceLine = items.find(i => i.item_id === S.rice.id), chickenLine = items.find(i => i.item_id === S.chicken.id);

      status(await c.Manager.post(`/purchase/orders/${po.id}/receive`, { items: [{ po_item_id: riceLine.id, quantity: 1 }] }), 403, 'manager receives');
      status(await c.Storekeeper.post(`/purchase/orders/${po.id}/receive`, { items: [{ po_item_id: riceLine.id, quantity: 60 }] }), 201, 'partial receipt');
      assert.equal((await c.Storekeeper.get(`/purchase/orders/${po.id}`)).data.status, 'partial');
      status(await c.Storekeeper.post(`/purchase/orders/${po.id}/receive`, { items: [{ po_item_id: riceLine.id, quantity: 41 }] }), 400, 'over-receipt');
      status(await c.Storekeeper.post(`/purchase/orders/${po.id}/receive`, { items: [{ po_item_id: riceLine.id, quantity: 40 }, { po_item_id: chickenLine.id, quantity: 50 }] }), 201, 'final receipt');
      assert.equal((await c.Storekeeper.get(`/purchase/orders/${po.id}`)).data.status, 'received');
      status(await c.Manager.post(`/purchase/orders/${po.id}/cancel`), 400, 'cancel received PO');
      status(await c.Storekeeper.post(`/purchase/orders/${po.id}/receive`, { items: [{ po_item_id: riceLine.id, quantity: 1 }] }), 400, 'receive on closed PO');

      // second PO at a different price -> weighted average cost
      const po2 = status(await c.Storekeeper.post('/purchase/orders', { supplier_id: S.supplier.id, items: [{ item_id: S.rice.id, quantity: 100, unit_cost: 2 }] }), 201, 'PO2').data;
      const l2 = (await c.Storekeeper.get(`/purchase/orders/${po2.id}`)).data.items[0];
      status(await c.Storekeeper.post(`/purchase/orders/${po2.id}/receive`, { items: [{ po_item_id: l2.id, quantity: 100 }] }), 201, 'receive PO2');
      const rice = (await c.Storekeeper.get(`/inventory/items/${S.rice.id}`)).data;
      assert.equal(num(rice.quantity_on_hand), 200);
      assert.equal(num(rice.avg_cost), 1.5);
      assert.equal(num((await c.Storekeeper.get(`/inventory/items/${S.chicken.id}`)).data.quantity_on_hand), 50);
    });

    it('supplier invoice only after goods received; no duplicates; paid once', async () => {
      const unreceived = status(await c.Storekeeper.post('/purchase/orders', { supplier_id: S.supplier.id, items: [{ item_id: S.rice.id, quantity: 5, unit_cost: 1 }] }), 201, 'PO3').data;
      status(await c.Accountant.post('/purchase/invoices', { po_id: unreceived.id, invoice_no: `S${RUN}X`, invoice_date: kuwaitDate(), amount: 5 }), 400, 'invoice before receipt');
      const inv = status(await c.Accountant.post('/purchase/invoices', { po_id: S.po.id, invoice_no: `S${RUN}`, invoice_date: kuwaitDate(), amount: 300 }), 201, 'supplier invoice').data;
      assert.equal(inv.due_date, kuwaitDate(30));
      status(await c.Accountant.post('/purchase/invoices', { po_id: S.po.id, invoice_no: `S${RUN}`, invoice_date: kuwaitDate(), amount: 300 }), 409, 'duplicate supplier invoice');
      status(await c.Accountant.post(`/purchase/invoices/${inv.id}/pay`), 200, 'pay supplier');
      status(await c.Accountant.post(`/purchase/invoices/${inv.id}/pay`), 400, 'pay supplier twice');
    });
  });

  describe('catering order -> kitchen -> delivery -> invoice -> payment', () => {
    it('order validation and pricing from the menu', async () => {
      const base = { customer_id: S.customer.id, venue: 'Grand Hall', guests: 40, items: [{ menu_item_id: S.menu.id, quantity: 40 }] };
      status(await c.Kitchen.post('/orders', { ...base, event_date: kuwaitDate(3) }), 403, 'kitchen creates order');
      status(await c.Sales.post('/orders', { ...base, event_date: kuwaitDate(-1) }), 400, 'past event date');
      status(await c.Sales.post('/orders', { ...base, event_date: kuwaitDate(3), discount: 500 }), 400, 'discount above subtotal');
      status(await c.Sales.post('/orders', { ...base, event_date: kuwaitDate(3), items: [] }), 400, 'no items');
      const o = status(await c.Sales.post('/orders', { ...base, event_date: kuwaitDate(3), unit_price: 0.001 }), 201, 'order').data;
      assert.equal(num(o.total), 120);                                     // 40 x 3.000, client cannot set prices
      assert.match(o.order_no, /^ORD-\d{4}-\d{5}$/);
      S.order = o;
    });

    it('status rules: only the right roles/paths move an order', async () => {
      status(await c.Sales.post(`/orders/${S.order.id}/status`, { status: 'ready' }), 403, 'sales marks ready (kitchen only)');
      status(await c.Manager.post(`/orders/${S.order.id}/status`, { status: 'ready' }), 400, 'skip steps (draft -> ready)');
      status(await c.Sales.post(`/orders/${S.order.id}/status`, { status: 'confirmed' }), 200, 'confirm');
      status(await c.Sales.put(`/orders/${S.order.id}`, { customer_id: S.customer.id, venue: 'x', guests: 1, event_date: kuwaitDate(3), items: [{ menu_item_id: S.menu.id, quantity: 1 }] }), 400, 'edit confirmed order');
      status(await c.Sales.post(`/orders/${S.order.id}/status`, { status: 'preparing' }), 400, 'preparing via generic endpoint');
      status(await c.Kitchen.post(`/orders/${S.order.id}/status`, { status: 'preparing' }), 400, 'kitchen preparing via generic endpoint');
      const notes = (await c.Kitchen.get('/notifications')).data;
      assert.ok(notes.some(n => n.message.includes(S.order.order_no)), 'kitchen was notified about the confirmed order');
    });

    it('kitchen start deducts ingredients exactly once, all-or-nothing', async () => {
      const req = status(await c.Kitchen.get(`/kitchen/orders/${S.order.id}/requirements`), 200, 'requirements').data;
      assert.equal(req.can_start, true);
      assert.equal(num(req.items.find(i => i.inventory_item_id === S.rice.id).required), 20);
      assert.equal(num(req.items.find(i => i.inventory_item_id === S.chicken.id).required), 8);

      // a huge order that cannot be served must change nothing
      const big = status(await c.Sales.post('/orders', { customer_id: S.customer.id, venue: 'Stadium', guests: 1000, event_date: kuwaitDate(5), items: [{ menu_item_id: S.menu.id, quantity: 1000 }] }), 201, 'big order').data;
      status(await c.Sales.post(`/orders/${big.id}/status`, { status: 'confirmed' }), 200, 'confirm big');
      const fail = status(await c.Kitchen.post(`/kitchen/orders/${big.id}/start`), 400, 'start without stock');
      assert.match(fail.message, /Insufficient stock/);
      assert.equal(num((await c.Storekeeper.get(`/inventory/items/${S.rice.id}`)).data.quantity_on_hand), 200, 'rice untouched after failed start');
      assert.equal((await c.Sales.get(`/orders/${big.id}`)).data.status, 'confirmed');
      status(await c.Sales.post(`/orders/${big.id}/status`, { status: 'cancelled' }), 200, 'cancel big');

      status(await c.Sales.post(`/kitchen/orders/${S.order.id}/start`), 403, 'sales starts kitchen');
      status(await c.Kitchen.post(`/kitchen/orders/${S.order.id}/start`), 200, 'start');
      assert.equal(num((await c.Storekeeper.get(`/inventory/items/${S.rice.id}`)).data.quantity_on_hand), 180);
      assert.equal(num((await c.Storekeeper.get(`/inventory/items/${S.chicken.id}`)).data.quantity_on_hand), 42);
      status(await c.Kitchen.post(`/kitchen/orders/${S.order.id}/start`), 400, 'start twice');
      const mv = (await c.Storekeeper.get(`/inventory/movements?item_id=${S.rice.id}&type=usage`)).data;
      assert.ok(mv.some(m => num(m.quantity) === -20 && m.ref_type === 'order'), 'usage movement logged');
      status(await c.Kitchen.post(`/orders/${S.order.id}/status`, { status: 'ready' }), 200, 'mark ready');
    });

    it('delivery: schedule, dispatch, complete -> order delivered, vehicle freed', async () => {
      S.vehicle = status(await c.Manager.post('/vehicles', { plate_no: `T${RUN}`.toUpperCase(), type: 'van' }), 201, 'vehicle').data;
      const body = { order_id: S.order.id, vehicle_id: S.vehicle.id, driver_id: S.driver.id, scheduled_at: new Date(Date.now() + 3600e3).toISOString() };
      const d = status(await c.Sales.post('/deliveries', body), 201, 'schedule').data;
      status(await c.Sales.post('/deliveries', body), 409, 'second active delivery');
      status(await c.Sales.post(`/deliveries/${d.id}/dispatch`), 200, 'dispatch');
      status(await c.Manager.put(`/vehicles/${S.vehicle.id}`, { status: 'maintenance' }), 400, 'maintenance while on a trip');
      status(await c.Sales.post(`/deliveries/${d.id}/complete`, {}), 200, 'complete');
      assert.equal((await c.Sales.get(`/orders/${S.order.id}`)).data.status, 'delivered');
      assert.equal((await c.Manager.get('/vehicles')).data.find(v => v.id === S.vehicle.id).status, 'available');
    });

    it('invoice from the delivered order; partial and full payment; overpay refused', async () => {
      status(await c.Sales.post('/invoices', { order_id: S.order.id }), 403, 'sales creates invoice');
      const inv = status(await c.Accountant.post('/invoices', { order_id: S.order.id }), 201, 'invoice').data;
      assert.equal(num(inv.total), 120);
      assert.equal(inv.due_date, kuwaitDate(15));
      S.invoice = inv;
      status(await c.Accountant.post('/invoices', { order_id: S.order.id }), 409, 'second invoice for same order');
      const p1 = status(await c.Accountant.post(`/invoices/${inv.id}/payments`, { amount: 50, method: 'knet' }), 201, 'payment 1').data;
      assert.equal(p1.invoice_status, 'partial'); assert.equal(p1.balance, 70);
      status(await c.Accountant.post(`/invoices/${inv.id}/payments`, { amount: 100, method: 'cash' }), 400, 'overpayment');
      status(await c.Sales.post(`/invoices/${inv.id}/payments`, { amount: 10, method: 'cash' }), 403, 'sales takes payment');
      status(await c.Accountant.post(`/invoices/${inv.id}/void`), 400, 'void a part-paid invoice');
      const p2 = status(await c.Accountant.post(`/invoices/${inv.id}/payments`, { amount: 70, method: 'cash' }), 201, 'payment 2').data;
      assert.equal(p2.invoice_status, 'paid');
      status(await c.Accountant.post(`/invoices/${inv.id}/payments`, { amount: 1, method: 'cash' }), 400, 'pay a paid invoice');
      const view = status(await c.Sales.get(`/invoices/${inv.id}`), 200, 'sales reads invoice').data;
      assert.equal(num(view.balance), 0); assert.equal(view.payments.length, 2); assert.equal(view.items.length, 1);
    });
  });

  describe('reports, dashboard and notifications', () => {
    it('reports reflect the data above and respect roles', async () => {
      status(await c.Sales.get('/reports/profit-loss'), 403, 'sales reads P&L');
      const pl = status(await c.Accountant.get(`/reports/profit-loss?from=${kuwaitDate(-1)}&to=${kuwaitDate(1)}`), 200, 'P&L').data;
      assert.ok(pl.accrual.revenue_invoiced >= 120, 'revenue includes the invoice');
      assert.ok(pl.accrual.purchases >= 300, 'purchases include the supplier invoice');
      assert.ok(pl.cash.received_from_customers >= 120, 'cash includes the payments');
      const sales = status(await c.Accountant.get(`/reports/sales?from=${kuwaitDate(-1)}&to=${kuwaitDate(1)}`), 200, 'sales report').data;
      assert.ok(sales.top_items.some(i => i.item === `Biryani ${RUN}`), 'top items include the dish');
      status(await c.Accountant.get('/reports/receivables'), 200, 'receivables');
      status(await c.Accountant.get('/reports/payables'), 200, 'payables');
      assert.ok(num((await c.Storekeeper.get('/reports/inventory-valuation')).data.total_value) > 0, 'inventory valuation');
    });

    it('dashboard sections depend on the role', async () => {
      const a = status(await c.admin.get('/dashboard'), 200, 'admin dashboard').data;
      assert.ok(a.operations && a.finance && a.hr, 'admin sees everything');
      const k = status(await c.Kitchen.get('/dashboard'), 200, 'kitchen dashboard').data;
      assert.ok(k.operations && !k.finance && !k.hr, 'kitchen sees operations only');
    });

    it('notifications are private and can be marked read', async () => {
      const list = (await c.Kitchen.get('/notifications')).data;
      assert.ok(list.length > 0);
      const n = list[0];
      status(await c.Sales.post(`/notifications/${n.id}/read`), 404, "reading someone else's notification");
      status(await c.Kitchen.post(`/notifications/${n.id}/read`), 200, 'mark read');
      status(await c.Kitchen.post('/notifications/read-all'), 200, 'mark all read');
      assert.equal((await c.Kitchen.get('/notifications/unread-count')).data.unread, 0);
    });
  });
});
