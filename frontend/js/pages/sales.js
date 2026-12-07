import { api } from '../api.js';
import { can } from '../state.js';
import { crudPage } from '../crud.js';
import { h, toast, badge, money, qty, hm, dateStr, today, yesNo, formModal, modal, makeForm, resolveFields,
         lineItems, dataTable, setLoading, errorBox, confirmBox } from '../ui.js';

/* ---------- customers ---------- */
export const customersPage = crudPage({
  title: 'Customers', subtitle: 'Individual and corporate clients', endpoint: '/customers', singular: 'customer',
  sort: 'name', searchPlaceholder: 'Name, code, phone, email',
  columns: [
    { label: 'Code', key: 'code', sort: 'code' }, { label: 'Name', key: 'name', sort: 'name' }, { label: 'Type', render: r => badge(r.type, 'in') },
    { label: 'Phone', key: 'phone' }, { label: 'Email', key: 'email' }, { label: 'Status', render: r => yesNo(r.is_active) },
  ],
  filters: [{ name: 'type', label: 'Type', type: 'select', options: ['individual', 'corporate'] },
    { name: 'active', label: 'Status', type: 'select', options: [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }] }],
  fields: [
    { name: 'name', label: 'Name', required: true }, { name: 'type', label: 'Type', type: 'select', options: ['individual', 'corporate'], required: true, default: 'individual' },
    { name: 'phone', label: 'Phone', required: true }, { name: 'email', label: 'Email', type: 'email' },
    { name: 'address', label: 'Address', type: 'textarea', full: true }, { name: 'notes', label: 'Notes', type: 'textarea', full: true },
    { name: 'is_active', label: 'Active', type: 'checkbox', editOnly: true },
  ],
  create: { roles: ['Sales', 'Manager'], label: '+ New customer' }, edit: { roles: ['Sales', 'Manager'] },
  remove: { roles: ['Manager'], label: 'Deactivate', confirm: 'Deactivate this customer? Order history is kept.', show: r => r.is_active },
});

/* ---------- menu ---------- */
const loadCategories = async () => (await api.get('/menu/categories')).data.map(c => ({ value: c.id, label: c.name }));

export const menuPage = crudPage({
  title: 'Menu & Food', subtitle: 'Dishes, prices and availability', endpoint: '/menu/items', singular: 'menu item',
  sort: 'name', searchPlaceholder: 'Dish name',
  columns: [
    { label: 'Name', key: 'name', sort: 'name' }, { label: 'Category', key: 'category' }, { label: 'Unit', key: 'unit' },
    { label: 'Price (KWD)', align: 'right', sort: 'unit_price', render: r => money(r.unit_price) },
    { label: 'Cost (KWD)', align: 'right', render: r => money(r.cost_price) },
    { label: 'Available', render: r => badge(r.is_available ? 'Yes' : 'No', r.is_available ? 'yes' : 'cancelled') },
  ],
  filters: [{ name: 'category_id', label: 'Category', type: 'select', load: loadCategories },
    { name: 'available', label: 'Availability', type: 'select', options: [{ value: 'true', label: 'Available' }, { value: 'false', label: 'Unavailable' }] }],
  fields: [
    { name: 'name', label: 'Dish name', required: true }, { name: 'category_id', label: 'Category', type: 'select', load: loadCategories, numeric: true },
    { name: 'unit', label: 'Unit', required: true, default: 'portion' }, { name: 'is_available', label: 'Available for orders', type: 'checkbox', default: true },
    { name: 'unit_price', label: 'Selling price (KWD)', type: 'number', step: '0.001', min: 0, required: true },
    { name: 'cost_price', label: 'Cost price (KWD)', type: 'number', step: '0.001', min: 0, default: 0 },
    { name: 'description', label: 'Description', type: 'textarea', full: true },
  ],
  create: { roles: ['Manager'], label: '+ New dish' }, edit: { roles: ['Manager'] },
  remove: { roles: ['Manager'], confirm: 'Delete this dish? If it was used in past orders it is hidden instead.' },
  toolbar: [{ label: '+ Category', roles: ['Manager'], run: reload => formModal({ title: 'New category', fields: [{ name: 'name', label: 'Category name', required: true }],
    onSubmit: async (v, close) => { await api.post('/menu/categories', v); toast('Category added', 'success'); close(); reload(); } }) }],
});

/* ---------- orders ---------- */
const STATUSES = ['draft', 'confirmed', 'preparing', 'ready', 'delivered', 'cancelled'];

// Opens the order detail dialog with the actions the current role may take.
export async function openOrderView(id, onChange = () => {}) {
  const content = h('div', {});
  modal({ title: 'Order', content, wide: true, actions: [{ label: 'Close', onClick: c => c() }] });

  async function refresh() {
    setLoading(content);
    try {
      const { data: o } = await api.get(`/orders/${id}`);
      const acts = [];
      const add = (label, roles, cls, fn, show = true) => { if (show && can(roles)) acts.push(h('button', { class: 'btn ' + cls, onClick: fn }, label)); };
      add('Confirm order', ['Sales', 'Manager'], 'btn-primary', () => status('confirmed'), o.status === 'draft');
      add('Edit', ['Sales', 'Manager'], 'btn-secondary', () => { editOrder(o, refresh); }, o.status === 'draft');
      add('Check stock', ['Kitchen', 'Manager', 'Storekeeper'], 'btn-secondary', () => showRequirements(o.id), o.status === 'confirmed');
      add('Start preparation', ['Kitchen', 'Manager'], 'btn-primary', startPrep, o.status === 'confirmed');
      add('Mark ready', ['Kitchen', 'Manager'], 'btn-primary', () => status('ready'), o.status === 'preparing');
      add('Cancel order', ['Sales', 'Manager'], 'btn-danger', () => status('cancelled', true), ['draft', 'confirmed', 'preparing', 'ready'].includes(o.status));

      content.replaceChildren(
        h('div', { style: 'display:flex;gap:8px;align-items:center;margin-bottom:12px;flex-wrap:wrap' }, h('h3', { style: 'margin:0' }, o.order_no), badge(o.status), h('span', { style: 'flex:1' }), acts),
        h('dl', { class: 'kv' },
          h('dt', {}, 'Customer'), h('dd', {}, `${o.customer_name} (${o.customer_code}) ${o.customer_phone || ''}`),
          h('dt', {}, 'Event'), h('dd', {}, `${dateStr(o.event_date)} ${hm(o.event_time) === '—' ? '' : hm(o.event_time)} · ${o.guests} guests`),
          h('dt', {}, 'Venue'), h('dd', {}, o.venue), h('dt', {}, 'Notes'), h('dd', {}, o.notes || '—')),
        dataTable([{ label: 'Item', key: 'item_name' }, { label: 'Qty', align: 'right', render: r => qty(r.quantity) },
          { label: 'Unit price', align: 'right', render: r => money(r.unit_price) }, { label: 'Total', align: 'right', render: r => money(r.line_total) }], o.items),
        h('div', { class: 'line-total' }, `Subtotal ${money(o.subtotal)} · Discount ${money(o.discount)} · `, h('strong', {}, `Total ${money(o.total)} KWD`)));
    } catch (e) { content.replaceChildren(errorBox(e, refresh)); }
  }

  async function status(to, needConfirm) {
    if (needConfirm && !(await confirmBox('Cancel this order?', { okLabel: 'Cancel order', danger: true }))) return;
    try { await api.post(`/orders/${id}/status`, { status: to }); toast(`Order ${to}`, 'success'); onChange(); refresh(); }
    catch (e) { toast(e.message, 'error'); }
  }
  async function startPrep() {
    if (!(await confirmBox('Start preparation? Ingredients will be deducted from stock.', { okLabel: 'Start' }))) return;
    try {
      const { data } = await api.post(`/kitchen/orders/${id}/start`);
      toast(`Preparation started – ${data.issued.length} ingredient(s) issued`, 'success');
      if (data.items_without_recipe.length) toast(`No recipe for: ${data.items_without_recipe.join(', ')}`, 'info');
      onChange(); refresh();
    } catch (e) { toast(e.message, 'error'); }
  }
  refresh();
}

export async function showRequirements(orderId) {
  const content = h('div', {});
  modal({ title: 'Ingredient requirements', content, wide: true, actions: [{ label: 'Close', onClick: c => c() }] });
  setLoading(content);
  try {
    const { data } = await api.get(`/kitchen/orders/${orderId}/requirements`);
    content.replaceChildren(
      h('p', {}, data.can_start ? badge('Stock is sufficient', 'yes') : badge('Shortage – cannot start', 'cancelled')),
      data.items.length ? dataTable([{ label: 'Ingredient', key: 'name' }, { label: 'Unit', key: 'unit' },
        { label: 'Required', align: 'right', render: r => qty(r.required) }, { label: 'On hand', align: 'right', render: r => qty(r.on_hand) },
        { label: 'Shortage', align: 'right', render: r => r.shortage > 0 ? badge(qty(r.shortage), 'cancelled') : '—' }], data.items)
        : h('p', { class: 'muted' }, 'No recipes are defined for the items in this order.'),
      data.items_without_recipe.length ? h('p', { class: 'muted' }, `Items without a recipe (nothing will be deducted): ${data.items_without_recipe.join(', ')}`) : null);
  } catch (e) { content.replaceChildren(errorBox(e)); }
}

async function editOrder(order, onDone) {
  const [customers, menu, branches] = await Promise.all([
    api.get('/customers', { active: 'true', limit: 100, sort: 'name' }).then(r => r.data).catch(() => []),
    api.get('/menu/items', { available: 'true', limit: 100, sort: 'name' }).then(r => r.data).catch(() => []),
    api.get('/branches').then(r => r.data.filter(b => b.is_active)).catch(() => []),
  ]);
  const fields = await resolveFields([
    { name: 'customer_id', label: 'Customer', type: 'select', required: true, numeric: true, options: customers.map(c => ({ value: c.id, label: `${c.code} – ${c.name}` })) },
    { name: 'event_date', label: 'Event date', type: 'date', required: true, default: today(), min: today() },
    { name: 'event_time', label: 'Event time', type: 'time' },
    { name: 'guests', label: 'Guests', type: 'number', step: 1, min: 1, required: true },
    { name: 'venue', label: 'Venue', required: true, full: true },
    { name: 'branch_id', label: 'Branch', type: 'select', numeric: true, options: branches.map(b => ({ value: b.id, label: b.name })) },
    { name: 'discount', label: 'Discount (KWD)', type: 'number', step: '0.001', min: 0, default: 0 },
    { name: 'notes', label: 'Notes', type: 'textarea', full: true },
  ]);
  const totalEl = h('div', { class: 'line-total' });
  const lines = lineItems({ options: menu.map(m => ({ value: m.id, label: `${m.name} (${money(m.unit_price)})`, price: m.unit_price })), showPrice: true,
    initial: order ? order.items.map(i => ({ value: i.menu_item_id, qty: Number(i.quantity) })) : [], onChange: recalc });
  const form = makeForm(fields, order || {}, order ? 'edit' : 'create');
  function recalc() {
    const disc = Number(form.inputs.discount ? form.inputs.discount.value : 0) || 0;
    totalEl.textContent = `Subtotal ${money(lines.total())} − discount ${money(disc)} = Total ${money(Math.max(0, lines.total() - disc))} KWD`;
  }
  form.inputs.discount.addEventListener('input', recalc); recalc();

  const content = h('form', { novalidate: true, onSubmit: e => e.preventDefault() }, form.el,
    h('h3', { style: 'margin:16px 0 8px' }, 'Menu items'), lines.el, totalEl);
  modal({ title: order ? `Edit ${order.order_no}` : 'New catering order', content, wide: true, actions: [
    { label: 'Cancel', onClick: c => c() },
    { label: order ? 'Save changes' : 'Create order', class: 'btn-primary', onClick: async close => {
      if (!form.validate()) { toast('Please fill the required fields', 'error'); return; }
      const items = lines.getLines().map(l => ({ menu_item_id: l.value, quantity: l.qty }));
      if (!items.length) { toast('Add at least one menu item with a quantity', 'error'); return; }
      try {
        const body = { ...form.values('create'), items };
        if (order) await api.put(`/orders/${order.id}`, body); else await api.post('/orders', body);
        toast(order ? 'Order updated' : 'Order created (draft)', 'success'); close(); onDone();
      } catch (e) { if (e.errors) form.setErrors(e.errors); toast(e.message, 'error'); }
    } }] });
}

export const ordersPage = crudPage({
  title: 'Catering Orders', subtitle: 'Customer → order → kitchen → delivery → invoice', endpoint: '/orders',
  sort: 'event_date', dir: 'desc', searchPlaceholder: 'Order no. or customer',
  columns: [
    { label: 'Order', key: 'order_no', sort: 'order_no' }, { label: 'Customer', key: 'customer_name' },
    { label: 'Event date', sort: 'event_date', render: r => `${r.event_date} ${r.event_time ? hm(r.event_time) : ''}` },
    { label: 'Guests', align: 'right', key: 'guests' }, { label: 'Status', sort: 'status', render: r => badge(r.status) },
    { label: 'Total (KWD)', align: 'right', sort: 'total', render: r => money(r.total) },
  ],
  filters: [{ name: 'status', label: 'Status', type: 'select', options: STATUSES },
    { name: 'from', label: 'Event from', type: 'date' }, { name: 'to', label: 'Event to', type: 'date' }],
  create: { roles: ['Sales', 'Manager'], label: '+ New order', run: reload => editOrder(null, reload) },
  actions: [{ label: 'View', roles: undefined, run: (r, reload) => openOrderView(r.id, reload) }],
});
