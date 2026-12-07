import { api } from '../api.js';
import { can, state } from '../state.js';
import { crudPage } from '../crud.js';
import { h, toast, badge, money, qty, dt, dateStr, today, monthStart, formModal, modal, dataTable, tabs, kpi, barChart,
         setLoading, errorBox, confirmBox } from '../ui.js';

/* ---------- invoices ---------- */
async function viewInvoice(id) {
  const content = h('div', {});
  modal({ title: 'Invoice', content, wide: true, actions: [
    { label: 'Print', onClick: () => { document.body.classList.add('printing'); window.addEventListener('afterprint', () => document.body.classList.remove('printing'), { once: true }); window.print(); } },
    { label: 'Close', onClick: c => c() }] });
  setLoading(content);
  try {
    const { data: i } = await api.get(`/invoices/${id}`);
    const company = state.settings.company_name || 'CATERPRO';
    content.replaceChildren(
      h('div', { style: 'display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px' },
        h('div', {}, h('h2', {}, company), state.settings.company_address ? h('div', { class: 'muted' }, state.settings.company_address) : null,
          state.settings.company_phone ? h('div', { class: 'muted' }, state.settings.company_phone) : null),
        h('div', { style: 'text-align:right' }, h('h2', {}, `Invoice ${i.invoice_no}`), badge(i.status), h('div', { class: 'muted' }, `Issued ${dateStr(i.issue_date)} · Due ${dateStr(i.due_date)}`))),
      h('dl', { class: 'kv' }, h('dt', {}, 'Bill to'), h('dd', {}, `${i.customer_name}${i.customer_phone ? ' · ' + i.customer_phone : ''}`),
        h('dt', {}, 'Address'), h('dd', {}, i.customer_address || '—'), h('dt', {}, 'Order'), h('dd', {}, i.order_no)),
      dataTable([{ label: 'Description', key: 'description' }, { label: 'Qty', align: 'right', render: r => qty(r.quantity) },
        { label: 'Unit price', align: 'right', render: r => money(r.unit_price) }, { label: 'Amount', align: 'right', render: r => money(r.line_total) }], i.items),
      h('div', { class: 'line-total' }, `Subtotal ${money(i.subtotal)} · Discount ${money(i.discount)}`),
      h('div', { class: 'line-total' }, `Total ${money(i.total)} KWD · Paid ${money(i.amount_paid)} · `, h('strong', {}, `Balance ${money(i.balance)} KWD`)),
      i.payments.length ? h('div', {}, h('h3', { style: 'margin:16px 0 8px' }, 'Payments'),
        dataTable([{ label: 'Date', key: 'paid_at' }, { label: 'Method', render: p => p.method.replace('_', ' ') }, { label: 'Reference', key: 'reference' },
          { label: 'Amount', align: 'right', render: p => money(p.amount) }], i.payments)) : null,
      state.settings.invoice_footer ? h('p', { class: 'muted', style: 'margin-top:16px' }, state.settings.invoice_footer) : null);
  } catch (e) { content.replaceChildren(errorBox(e)); }
}

export const invoicesPage = crudPage({
  title: 'Invoices & Billing', subtitle: 'Invoices are generated from delivered orders; payments can be partial', endpoint: '/invoices', singular: 'invoice',
  sort: undefined, searchPlaceholder: 'Invoice no. or customer',
  columns: [
    { label: 'Invoice', key: 'invoice_no' }, { label: 'Customer', key: 'customer_name' }, { label: 'Order', key: 'order_no' },
    { label: 'Issued', key: 'issue_date' }, { label: 'Due', render: r => r.is_overdue ? h('span', {}, r.due_date, ' ', badge('overdue')) : r.due_date },
    { label: 'Total', align: 'right', render: r => money(r.total) }, { label: 'Paid', align: 'right', render: r => money(r.amount_paid) },
    { label: 'Balance', align: 'right', render: r => money(r.balance) }, { label: 'Status', render: r => badge(r.status) },
  ],
  filters: [{ name: 'status', label: 'Status', type: 'select', options: ['unpaid', 'partial', 'paid', 'void'] },
    { name: 'overdue', label: 'Overdue', type: 'select', options: [{ value: 'true', label: 'Overdue only' }] }],
  fields: [
    { name: 'order_id', label: 'Delivered order', type: 'select', numeric: true, required: true, full: true,
      load: async () => (await api.get('/orders', { status: 'delivered', limit: 100, sort: 'event_date', dir: 'desc' })).data.map(o => ({ value: o.id, label: `${o.order_no} – ${o.customer_name} (${money(o.total)} KWD)` })) },
    { name: 'due_days', label: 'Due in (days)', type: 'number', step: 1, min: 0, help: `Leave empty to use the default (${state.settings.invoice_due_days ?? 15} days)` },
    { name: 'notes', label: 'Notes', type: 'textarea', full: true },
  ],
  create: { roles: ['Accountant', 'Manager'], label: '+ Create invoice' },
  actions: [
    { label: 'View', run: r => viewInvoice(r.id) },
    { label: 'Payment', class: 'btn-success', roles: ['Accountant'], show: r => ['unpaid', 'partial'].includes(r.status), run: (r, reload) => formModal({
      title: `Record payment – ${r.invoice_no}`, submitLabel: 'Save payment',
      fields: [
        { name: 'amount', label: `Amount (balance ${money(r.balance)})`, type: 'number', step: '0.001', min: 0, required: true, default: r.balance },
        { name: 'method', label: 'Method', type: 'select', options: ['cash', 'knet', 'card', 'bank_transfer', 'cheque'], required: true, default: 'knet' },
        { name: 'paid_at', label: 'Payment date', type: 'date', default: today() }, { name: 'reference', label: 'Reference' },
        { name: 'notes', label: 'Notes', type: 'textarea', full: true }],
      onSubmit: async (v, close) => { const res = await api.post(`/invoices/${r.id}/payments`, v);
        toast(`Payment saved – invoice is ${res.data.invoice_status}`, 'success'); close(); reload(); } }) },
    { label: 'Void', class: 'btn-danger', roles: ['Accountant', 'Manager'], show: r => r.status === 'unpaid' && Number(r.amount_paid) === 0, run: async (r, reload) => {
      if (!(await confirmBox(`Void invoice ${r.invoice_no}? The order can then be invoiced again.`, { okLabel: 'Void invoice', danger: true }))) return;
      try { await api.post(`/invoices/${r.id}/void`); toast('Invoice voided', 'success'); reload(); } catch (e) { toast(e.message, 'error'); } } },
  ],
});

/* ---------- accounting (expenses) ---------- */
const loadExpenseCategories = async () => (await api.get('/accounting/categories')).data.map(c => ({ value: c.id, label: c.name }));

export const accountingPage = crudPage({
  title: 'Accounting – Expenses', subtitle: 'Operating expenses. Revenue, purchases and payroll come automatically from the other modules.',
  endpoint: '/accounting/expenses', singular: 'expense', searchPlaceholder: 'Description, payee, reference',
  columns: [
    { label: 'Date', key: 'expense_date' }, { label: 'Category', key: 'category' }, { label: 'Description', key: 'description' }, { label: 'Payee', key: 'payee' },
    { label: 'Method', render: r => r.payment_method.replace('_', ' ') }, { label: 'Amount (KWD)', align: 'right', render: r => money(r.amount) },
  ],
  onLoaded: (res, info) => { info.textContent = `Total of all matching expenses: ${money(res.meta.total_amount)} KWD`; },
  filters: [{ name: 'category_id', label: 'Category', type: 'select', load: loadExpenseCategories },
    { name: 'from', label: 'From', type: 'date' }, { name: 'to', label: 'To', type: 'date' }],
  fields: [
    { name: 'category_id', label: 'Category', type: 'select', load: loadExpenseCategories, numeric: true, required: true },
    { name: 'expense_date', label: 'Date', type: 'date', required: true, default: today() },
    { name: 'amount', label: 'Amount (KWD)', type: 'number', step: '0.001', min: 0, required: true },
    { name: 'payment_method', label: 'Paid by', type: 'select', options: ['cash', 'knet', 'card', 'bank_transfer', 'cheque'], required: true, default: 'cash', nullable: false },
    { name: 'payee', label: 'Payee' }, { name: 'reference', label: 'Reference' },
    { name: 'branch_id', label: 'Branch', type: 'select', numeric: true, load: async () => (await api.get('/branches')).data.map(b => ({ value: b.id, label: b.name })) },
    { name: 'description', label: 'Description', type: 'textarea', required: true, full: true, nullable: false },
  ],
  create: { roles: ['Accountant'], label: '+ New expense' }, edit: { roles: ['Accountant'] },
  remove: { roles: ['Accountant'], confirm: 'Delete this expense? This cannot be undone.' },
  toolbar: [{ label: '+ Category', roles: ['Accountant'], run: reload => formModal({ title: 'New expense category', fields: [{ name: 'name', label: 'Category name', required: true }],
    onSubmit: async (v, close) => { await api.post('/accounting/categories', v); toast('Category added', 'success'); close(); reload(); } }) }],
});

/* ---------- reports ---------- */
function rangeControls(load, withGroup) {
  const state_ = { from: monthStart(), to: today(), group: 'month' };
  const from = h('input', { type: 'date', value: state_.from, onChange: e => { state_.from = e.target.value; } });
  const to = h('input', { type: 'date', value: state_.to, onChange: e => { state_.to = e.target.value; } });
  const group = withGroup ? h('select', { onChange: e => { state_.group = e.target.value; } }, h('option', { value: 'month' }, 'By month'), h('option', { value: 'day' }, 'By day')) : null;
  const el = h('div', { class: 'filters' },
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'From'), from), h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'To'), to),
    group ? h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Group'), group) : null,
    h('button', { class: 'btn btn-primary', onClick: () => load(state_) }, 'Apply'));
  return { el, state: state_ };
}

async function profitLoss(box) {
  const out = h('div', {});
  async function load(s) {
    setLoading(out);
    try {
      const { data } = await api.get('/reports/profit-loss', { from: s.from, to: s.to });
      const a = data.accrual, c = data.cash;
      out.replaceChildren(
        h('h3', { style: 'margin-bottom:10px' }, 'Profit & loss (accrual)'),
        h('div', { class: 'kpis' }, kpi('Revenue invoiced', money(a.revenue_invoiced)), kpi('Supplier purchases', money(a.purchases)), kpi('Payroll', money(a.payroll)),
          kpi('Other expenses', money(a.other_expenses)), kpi('Net profit', money(a.net_profit), `Margin ${a.margin_percent}%`, a.net_profit >= 0 ? 'good' : 'bad')),
        h('div', { class: 'grid-2' },
          h('div', { class: 'card' }, h('h3', {}, 'Revenue vs costs (KWD)'), barChart([{ label: 'Revenue', value: a.revenue_invoiced }, { label: 'Purchases', value: a.purchases },
            { label: 'Payroll', value: a.payroll }, { label: 'Expenses', value: a.other_expenses }], { format: money })),
          h('div', { class: 'card' }, h('h3', {}, 'Expenses by category'),
            dataTable([{ label: 'Category', key: 'category' }, { label: 'Amount', align: 'right', render: r => money(r.amount) }], a.expenses_by_category, { empty: 'No expenses in this period' }))),
        h('h3', { style: 'margin:18px 0 10px' }, 'Cash view'),
        h('div', { class: 'kpis' }, kpi('Received from customers', money(c.received_from_customers)), kpi('Paid to suppliers', money(c.paid_to_suppliers)),
          kpi('Salaries paid', money(c.salaries_paid)), kpi('Expenses paid', money(c.other_expenses_paid)), kpi('Net cash', money(c.net_cash), '', c.net_cash >= 0 ? 'good' : 'bad')));
    } catch (e) { out.replaceChildren(errorBox(e, () => load(s))); }
  }
  const rc = rangeControls(load, false);
  box.replaceChildren(rc.el, out); await load(rc.state);
}

async function salesReport(box) {
  const out = h('div', {});
  async function load(s) {
    setLoading(out);
    try {
      const { data } = await api.get('/reports/sales', { from: s.from, to: s.to, group: s.group });
      const totalInv = data.series.reduce((x, r) => x + Math.round(Number(r.invoiced) * 1000), 0) / 1000;
      const totalCol = data.series.reduce((x, r) => x + Math.round(Number(r.collected) * 1000), 0) / 1000;
      out.replaceChildren(
        h('div', { class: 'kpis' }, kpi('Invoiced', money(totalInv)), kpi('Collected', money(totalCol)), kpi('Invoices', data.series.reduce((x, r) => x + r.invoices, 0))),
        h('div', { class: 'card' }, h('h3', {}, `Revenue invoiced (${data.group === 'day' ? 'daily' : 'monthly'}, KWD)`),
          barChart(data.series.map(r => ({ label: data.group === 'day' ? r.period.slice(5) : r.period.slice(0, 7), value: Number(r.invoiced) })), { format: v => v.toFixed(0) })),
        h('div', { class: 'grid-2', style: 'margin-top:16px' },
          h('div', { class: 'card' }, h('h3', {}, 'Top dishes'), dataTable([{ label: 'Dish', key: 'item' }, { label: 'Qty', align: 'right', render: r => qty(r.quantity) }, { label: 'Revenue', align: 'right', render: r => money(r.revenue) }], data.top_items)),
          h('div', { class: 'card' }, h('h3', {}, 'Top customers'), dataTable([{ label: 'Customer', key: 'customer' }, { label: 'Invoices', align: 'right', key: 'invoices' }, { label: 'Invoiced', align: 'right', render: r => money(r.invoiced) }], data.top_customers))));
    } catch (e) { out.replaceChildren(errorBox(e, () => load(s))); }
  }
  const rc = rangeControls(load, true);
  box.replaceChildren(rc.el, out); await load(rc.state);
}

const agingReport = (url, who) => async box => {
  const { data } = await api.get(url);
  const a = data.aging;
  box.replaceChildren(
    h('div', { class: 'kpis' }, kpi('Total outstanding', money(a.total)), kpi('Not yet due', money(a.current)), kpi('1–30 days late', money(a.d1_30)),
      kpi('31–60 days late', money(a.d31_60)), kpi('Over 60 days late', money((a.d61_90 * 1000 + a.d90_plus * 1000) / 1000), '', a.d61_90 + a.d90_plus > 0 ? 'bad' : '')),
    h('div', { class: 'card' }, h('h3', {}, `Aging as of ${data.as_of} (KWD)`),
      barChart([{ label: 'Current', value: a.current }, { label: '1-30', value: a.d1_30 }, { label: '31-60', value: a.d31_60 }, { label: '61-90', value: a.d61_90 }, { label: '90+', value: a.d90_plus }], { format: money })),
    h('div', { style: 'margin-top:16px' }, dataTable([{ label: 'Invoice', key: 'invoice_no' }, { label: who, key: who.toLowerCase() }, { label: 'Due', key: 'due_date' },
      { label: 'Balance (KWD)', align: 'right', render: r => money(r.balance) }], data.invoices, { empty: 'Nothing outstanding' })));
};

async function inventoryValuation(box) {
  const { data } = await api.get('/reports/inventory-valuation');
  box.replaceChildren(h('div', { class: 'kpis' }, kpi('Total stock value (KWD)', money(data.total_value)), kpi('Low stock items', data.low_stock_count, '', data.low_stock_count ? 'bad' : '')),
    dataTable([{ label: 'SKU', key: 'sku' }, { label: 'Item', key: 'name' }, { label: 'Category', key: 'category' }, { label: 'On hand', align: 'right', render: r => `${qty(r.quantity_on_hand)} ${r.unit}` },
      { label: 'Avg cost', align: 'right', render: r => money(r.avg_cost) }, { label: 'Value', align: 'right', render: r => money(r.value) }, { label: '', render: r => r.is_low ? badge('Low', 'low') : '' }], data.items));
}

export const reportsPage = (initial) => async root => {
  root.replaceChildren(h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Reports & Analytics'), h('div', { class: 'sub' }, 'Financial and sales reports'))),
    tabs([
      { id: 'sales', label: 'Sales', render: salesReport }, { id: 'pl', label: 'Profit & loss', render: profitLoss },
      { id: 'ar', label: 'Receivables', render: agingReport('/reports/receivables', 'Customer') }, { id: 'ap', label: 'Payables', render: agingReport('/reports/payables', 'Supplier') },
      { id: 'inv', label: 'Inventory value', render: inventoryValuation },
    ], initial));
};
