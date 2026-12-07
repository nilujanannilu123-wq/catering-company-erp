import { api } from '../api.js';
import { can } from '../state.js';
import { crudPage } from '../crud.js';
import { h, toast, badge, money, qty, dt, dateStr, today, modal, makeForm, resolveFields, lineItems, dataTable, tabs, confirmBox, setLoading } from '../ui.js';

const loadInventory = () => api.get('/inventory/items', { active: 'true', limit: 100, sort: 'name' }).then(r => r.data);
const loadSuppliers = async () => (await api.get('/suppliers', { active: 'true', limit: 100, sort: 'name' })).data.map(s => ({ value: s.id, label: `${s.code} – ${s.name}` }));

/* ---- purchase requests ---- */
async function newRequest(reload) {
  const inv = await loadInventory();
  const notes = makeForm([{ name: 'notes', label: 'Notes', type: 'textarea', full: true }], {}, 'create');
  const lines = lineItems({ options: inv.map(i => ({ value: i.id, label: `${i.name} (${i.unit}) – on hand ${qty(i.quantity_on_hand)}` })), qtyLabel: 'Quantity needed' });
  modal({ title: 'New purchase request', wide: true, content: h('div', {}, notes.el, h('h3', { style: 'margin:16px 0 8px' }, 'Items needed'), lines.el),
    actions: [{ label: 'Cancel', onClick: c => c() }, { label: 'Submit request', class: 'btn-primary', onClick: async close => {
      const items = lines.getLines().map(l => ({ item_id: l.value, quantity: l.qty }));
      if (!items.length) { toast('Add at least one item', 'error'); return; }
      try { await api.post('/purchase/requests', { ...notes.values('create'), items }); toast('Request sent for approval', 'success'); close(); reload(); }
      catch (e) { toast(e.message, 'error'); }
    } }] });
}

async function viewRequest(r) {
  const { data } = await api.get(`/purchase/requests/${r.id}`);
  modal({ title: data.pr_no, wide: true, actions: [{ label: 'Close', onClick: c => c() }], content: h('div', {},
    h('p', {}, badge(data.status), ` requested by ${data.requested_by_name} · ${dt(data.created_at)}`), data.notes ? h('p', { class: 'muted' }, data.notes) : null,
    dataTable([{ label: 'Item', key: 'item_name' }, { label: 'Quantity', align: 'right', render: i => `${qty(i.quantity)} ${i.unit}` }], data.items)) });
}

async function decide(r, kind, reload) {
  if (!(await confirmBox(`${kind === 'approve' ? 'Approve' : 'Reject'} ${r.pr_no}?`, { okLabel: kind === 'approve' ? 'Approve' : 'Reject', danger: kind === 'reject' }))) return;
  try { await api.post(`/purchase/requests/${r.id}/${kind}`); toast(`Request ${kind}d`, 'success'); reload(); } catch (e) { toast(e.message, 'error'); }
}

const requests = crudPage({
  endpoint: '/purchase/requests', search: false, empty: 'No purchase requests',
  columns: [{ label: 'Request', key: 'pr_no' }, { label: 'By', key: 'requested_by_name' }, { label: 'Status', render: r => badge(r.status) },
    { label: 'Created', render: r => dt(r.created_at) }, { label: 'Notes', key: 'notes' }],
  filters: [{ name: 'status', label: 'Status', type: 'select', options: ['pending', 'approved', 'rejected', 'ordered'] }],
  create: { roles: ['Storekeeper', 'Kitchen', 'Manager'], label: '+ New request', run: newRequest },
  actions: [
    { label: 'View', run: r => viewRequest(r) },
    { label: 'Approve', class: 'btn-success', roles: ['Manager'], show: r => r.status === 'pending', run: (r, reload) => decide(r, 'approve', reload) },
    { label: 'Reject', class: 'btn-danger', roles: ['Manager'], show: r => r.status === 'pending', run: (r, reload) => decide(r, 'reject', reload) },
    { label: 'Create PO', class: 'btn-primary', roles: ['Storekeeper', 'Manager'], show: r => r.status === 'approved', run: async (r, reload) => {
      const { data } = await api.get(`/purchase/requests/${r.id}`); newOrder(reload, data); } },
  ],
});

/* ---- purchase orders ---- */
async function newOrder(reload, fromRequest) {
  const inv = await loadInventory();
  const fields = await resolveFields([
    { name: 'supplier_id', label: 'Supplier', type: 'select', load: loadSuppliers, numeric: true, required: true },
    { name: 'expected_date', label: 'Expected delivery', type: 'date' }, { name: 'notes', label: 'Notes', type: 'textarea', full: true }]);
  const form = makeForm(fields, {}, 'create');
  const totalEl = h('div', { class: 'line-total' });
  const lines = lineItems({ options: inv.map(i => ({ value: i.id, label: `${i.name} (${i.unit})`, price: i.avg_cost })), qtyLabel: 'Quantity', costLabel: 'Unit cost (KWD)',
    initial: fromRequest ? fromRequest.items.map(i => ({ value: i.item_id, qty: Number(i.quantity) })) : [], onChange: recalc });
  function recalc() {
    const t = lines.getLines().reduce((s, l) => s + Math.round(l.qty * (l.cost || 0) * 1000), 0) / 1000;
    totalEl.textContent = `Order total: ${money(t)} KWD`;
  }
  recalc();
  modal({ title: fromRequest ? `Purchase order for ${fromRequest.pr_no}` : 'New purchase order', wide: true,
    content: h('div', {}, form.el, h('h3', { style: 'margin:16px 0 8px' }, 'Items'), lines.el, totalEl),
    actions: [{ label: 'Cancel', onClick: c => c() }, { label: 'Create order', class: 'btn-primary', onClick: async close => {
      if (!form.validate()) return;
      const items = lines.getLines().map(l => ({ item_id: l.value, quantity: l.qty, unit_cost: l.cost }));
      if (!items.length || items.some(i => i.unit_cost === undefined)) { toast('Every line needs an item, quantity and unit cost', 'error'); return; }
      try {
        const body = { ...form.values('create'), items }; if (fromRequest) body.request_id = fromRequest.id;
        await api.post('/purchase/orders', body); toast('Purchase order issued', 'success'); close(); reload();
      } catch (e) { toast(e.message, 'error'); }
    } }] });
}

async function receiveGoods(r, reload) {
  const { data } = await api.get(`/purchase/orders/${r.id}`);
  const open = data.items.filter(i => Number(i.quantity_received) < Number(i.quantity_ordered));
  const inputs = open.map(i => {
    const remaining = Number((Number(i.quantity_ordered) - Number(i.quantity_received)).toFixed(3));
    return { i, remaining, input: h('input', { type: 'number', step: 'any', min: '0', max: remaining, value: remaining }) };
  });
  const notes = makeForm([{ name: 'notes', label: 'Delivery note / remarks', type: 'textarea', full: true }], {}, 'create');
  modal({ title: `Receive goods – ${data.po_no}`, wide: true,
    content: h('div', {}, h('p', { class: 'muted' }, 'Enter the quantity actually received for each line (leave 0 for nothing). Stock and average cost update immediately.'),
      dataTable([{ label: 'Item', key: 'item_name' }, { label: 'Ordered', align: 'right', render: i => qty(i.quantity_ordered) },
        { label: 'Received so far', align: 'right', render: i => qty(i.quantity_received) }, { label: 'Unit cost', align: 'right', render: i => money(i.unit_cost) }], data.items),
      h('h3', { style: 'margin:16px 0 8px' }, 'Receiving now'),
      ...inputs.map(x => h('label', { class: 'field', style: 'margin-bottom:8px' }, h('span', { class: 'field-label' }, `${x.i.item_name} (max ${qty(x.remaining)} ${x.i.unit})`), x.input)), notes.el),
    actions: [{ label: 'Cancel', onClick: c => c() }, { label: 'Confirm receipt', class: 'btn-primary', onClick: async close => {
      const items = inputs.filter(x => Number(x.input.value) > 0).map(x => ({ po_item_id: x.i.id, quantity: Number(x.input.value) }));
      if (!items.length) { toast('Enter a quantity for at least one line', 'error'); return; }
      try { await api.post(`/purchase/orders/${r.id}/receive`, { ...notes.values('create'), items }); toast('Goods received and stock updated', 'success'); close(); reload(); }
      catch (e) { toast(e.message, 'error'); }
    } }] });
}

async function viewOrder(r) {
  const { data } = await api.get(`/purchase/orders/${r.id}`);
  modal({ title: data.po_no, wide: true, actions: [{ label: 'Close', onClick: c => c() }], content: h('div', {},
    h('p', {}, badge(data.status), ` ${data.supplier_name} · expected ${dateStr(data.expected_date)} · total ${money(data.total)} KWD`),
    dataTable([{ label: 'Item', key: 'item_name' }, { label: 'Ordered', align: 'right', render: i => qty(i.quantity_ordered) },
      { label: 'Received', align: 'right', render: i => qty(i.quantity_received) }, { label: 'Unit cost', align: 'right', render: i => money(i.unit_cost) },
      { label: 'Line total', align: 'right', render: i => money(Number(i.quantity_ordered) * Number(i.unit_cost)) }], data.items),
    data.receipts.length ? h('p', { class: 'muted', style: 'margin-top:10px' }, `Receipts: ${data.receipts.map(g => g.grn_no).join(', ')}`) : null) });
}

const orders = crudPage({
  endpoint: '/purchase/orders', search: false, empty: 'No purchase orders',
  columns: [{ label: 'PO', key: 'po_no' }, { label: 'Supplier', key: 'supplier_name' }, { label: 'Status', render: r => badge(r.status) },
    { label: 'Expected', render: r => dateStr(r.expected_date) }, { label: 'Total (KWD)', align: 'right', render: r => money(r.total) }, { label: 'Created', render: r => dt(r.created_at) }],
  filters: [{ name: 'status', label: 'Status', type: 'select', options: ['issued', 'partial', 'received', 'cancelled'] }],
  create: { roles: ['Storekeeper', 'Manager'], label: '+ New purchase order', run: reload => newOrder(reload) },
  actions: [
    { label: 'View', run: r => viewOrder(r) },
    { label: 'Receive goods', class: 'btn-primary', roles: ['Storekeeper'], show: r => ['issued', 'partial'].includes(r.status), run: (r, reload) => receiveGoods(r, reload) },
    { label: 'Cancel', class: 'btn-danger', roles: ['Manager'], show: r => r.status === 'issued', run: async (r, reload) => {
      if (!(await confirmBox(`Cancel ${r.po_no}?`, { okLabel: 'Cancel PO', danger: true }))) return;
      try { await api.post(`/purchase/orders/${r.id}/cancel`); toast('Purchase order cancelled', 'success'); reload(); } catch (e) { toast(e.message, 'error'); } } },
  ],
});

/* ---- supplier invoices ---- */
const supplierInvoices = crudPage({
  endpoint: '/purchase/invoices', search: false, empty: 'No supplier invoices', singular: 'supplier invoice',
  columns: [{ label: 'Invoice', key: 'invoice_no' }, { label: 'Supplier', key: 'supplier_name' }, { label: 'PO', key: 'po_no' },
    { label: 'Invoice date', key: 'invoice_date' }, { label: 'Due', key: 'due_date' }, { label: 'Amount (KWD)', align: 'right', render: r => money(r.amount) },
    { label: 'Status', render: r => badge(r.status) }],
  filters: [{ name: 'status', label: 'Status', type: 'select', options: ['unpaid', 'paid'] }],
  fields: [
    { name: 'po_id', label: 'Purchase order (goods received)', type: 'select', numeric: true, required: true,
      load: async () => (await api.get('/purchase/orders', { limit: 100 })).data.filter(p => ['partial', 'received'].includes(p.status)).map(p => ({ value: p.id, label: `${p.po_no} – ${p.supplier_name} (${money(p.total)})` })) },
    { name: 'invoice_no', label: 'Supplier invoice no.', required: true }, { name: 'invoice_date', label: 'Invoice date', type: 'date', required: true, default: today() },
    { name: 'amount', label: 'Amount (KWD)', type: 'number', step: '0.001', min: 0, required: true },
  ],
  create: { roles: ['Accountant'], label: '+ Book invoice' },
  actions: [{ label: 'Mark paid', class: 'btn-success', roles: ['Accountant'], show: r => r.status === 'unpaid', run: async (r, reload) => {
    if (!(await confirmBox(`Mark ${r.invoice_no} (${money(r.amount)} KWD) as paid today?`, { okLabel: 'Mark paid' }))) return;
    try { await api.post(`/purchase/invoices/${r.id}/pay`); toast('Invoice paid', 'success'); reload(); } catch (e) { toast(e.message, 'error'); } } }],
});

export async function purchasePage(root) {
  root.replaceChildren(h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Purchasing'), h('div', { class: 'sub' }, 'Request → approval → purchase order → goods received → supplier invoice'))),
    tabs([{ id: 'req', label: 'Requests', render: requests }, { id: 'po', label: 'Purchase orders', render: orders, show: can(['Storekeeper', 'Manager', 'Accountant']) },
      { id: 'inv', label: 'Supplier invoices', render: supplierInvoices, show: can(['Accountant', 'Manager']) }]));
}
