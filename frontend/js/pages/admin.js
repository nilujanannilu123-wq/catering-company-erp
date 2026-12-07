import { api } from '../api.js';
import { can, state } from '../state.js';
import { crudPage } from '../crud.js';
import { h, toast, badge, money, dt, today, yesNo, formModal, makeForm, dataTable, kpi, barChart, lineChart, setLoading, errorBox, dateStr, hm } from '../ui.js';
import { openOrderView } from './sales.js';

/* ---------- dashboard ---------- */
export async function dashboardPage(root) {
  setLoading(root);
  try {
    const { data } = await api.get('/dashboard');
    const parts = [h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, `Welcome, ${state.user.name}`), h('div', { class: 'sub' }, `${data.as_of} · ${data.role}`)))];

    if (data.operations) {
      const o = data.operations;
      parts.push(h('div', { class: 'kpis' }, kpi('Events today', o.events_today), kpi('Events next 7 days', o.events_next_7_days),
        kpi('Low stock items', o.low_stock_items, '', o.low_stock_items ? 'bad' : ''), kpi('Purchase requests pending', o.pending_purchase_requests)),
        h('div', { class: 'grid-2' },
          h('div', { class: 'card' }, h('h3', {}, 'Orders by status'), barChart(o.orders_by_status.map(s => ({ label: s.status, value: s.count })))),
          h('div', { class: 'card' }, h('h3', {}, 'Upcoming events'),
            dataTable([{ label: 'Order', key: 'order_no' }, { label: 'Customer', key: 'customer' }, { label: 'Date', render: r => `${r.event_date} ${r.event_time ? hm(r.event_time) : ''}` },
              { label: 'Guests', align: 'right', key: 'guests' }, { label: 'Status', render: r => badge(r.status) }], o.upcoming_events,
              { empty: 'No upcoming events', actions: can(['Sales', 'Manager', 'Kitchen', 'Accountant']) ? [{ label: 'Open', onClick: r => openOrderView(r.id) }] : [] }))));
    }
    if (data.finance) {
      const f = data.finance;
      parts.push(h('h3', { style: 'margin:20px 0 10px' }, 'Finance this month'),
        h('div', { class: 'kpis' }, kpi('Invoiced (KWD)', money(f.month_invoiced)), kpi('Collected (KWD)', money(f.month_collected)),
          kpi('Outstanding receivables', money(f.outstanding_receivables)), kpi('Overdue invoices', f.overdue_invoices, '', f.overdue_invoices ? 'bad' : '')),
        h('div', { class: 'card' }, h('h3', {}, 'Revenue – last 6 months (KWD)'), lineChart(f.monthly_revenue_last_6.map(m => ({ label: m.month, value: m.invoiced })), { format: v => v.toFixed(0) })));
    }
    if (data.hr) {
      const r = data.hr;
      parts.push(h('h3', { style: 'margin:20px 0 10px' }, 'People'),
        h('div', { class: 'kpis' }, kpi('Active employees', r.active_employees), kpi('Absent today', r.absent_today)),
        h('div', { class: 'card' }, h('h3', {}, 'Employees by department'), barChart(r.by_department.map(d => ({ label: d.department, value: d.employees })))));
    }
    if (parts.length === 1) parts.push(h('div', { class: 'card muted' }, 'Use the menu on the left to open your modules.'));
    root.replaceChildren(...parts);
  } catch (e) { root.replaceChildren(errorBox(e, () => dashboardPage(root))); }
}

/* ---------- branches ---------- */
export const branchesPage = crudPage({
  title: 'Branches', subtitle: 'Company locations', endpoint: '/branches', singular: 'branch', search: true,
  columns: [{ label: 'Code', key: 'code' }, { label: 'Name', key: 'name' }, { label: 'Phone', key: 'phone' }, { label: 'Address', key: 'address' },
    { label: 'Active staff', align: 'right', key: 'employees' }, { label: 'Status', render: r => yesNo(r.is_active) }],
  filters: [{ name: 'active', label: 'Status', type: 'select', options: [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }] }],
  fields: [{ name: 'code', label: 'Code', required: true }, { name: 'name', label: 'Name', required: true }, { name: 'phone', label: 'Phone' },
    { name: 'is_active', label: 'Active', type: 'checkbox', editOnly: true }, { name: 'address', label: 'Address', type: 'textarea', full: true }],
  create: { roles: ['Manager'], label: '+ New branch' }, edit: { roles: ['Manager'] },
  remove: { roles: ['Manager'], label: 'Deactivate', confirm: 'Deactivate this branch?', show: r => r.is_active },
});

/* ---------- users ---------- */
const loadRoles = async () => (await api.get('/roles')).data.map(r => ({ value: r.name, label: r.name }));

export const usersPage = crudPage({
  title: 'Users & Roles', subtitle: 'Who can sign in and what they can do (Admin only)', endpoint: '/users', singular: 'user', searchPlaceholder: 'Name or email',
  columns: [{ label: 'Name', key: 'name' }, { label: 'Email', key: 'email' }, { label: 'Role', render: r => badge(r.role, 'in') }, { label: 'Branch', key: 'branch' },
    { label: 'Status', render: r => yesNo(r.is_active) }, { label: 'Last sign-in', render: r => dt(r.last_login) }],
  filters: [{ name: 'role', label: 'Role', type: 'select', load: loadRoles }, { name: 'active', label: 'Status', type: 'select', options: [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }] }],
  fields: [
    { name: 'name', label: 'Full name', required: true }, { name: 'email', label: 'Email', type: 'email', required: true, createOnly: true },
    { name: 'password', label: 'Password', type: 'password', required: true, createOnly: true, help: 'At least 8 characters, with a letter and a number' },
    { name: 'role', label: 'Role', type: 'select', load: loadRoles, required: true },
    { name: 'branch_id', label: 'Branch', type: 'select', numeric: true, load: async () => (await api.get('/branches')).data.filter(b => b.is_active).map(b => ({ value: b.id, label: b.name })) },
    { name: 'is_active', label: 'Active (can sign in)', type: 'checkbox', editOnly: true },
  ],
  create: { roles: [], label: '+ New user' }, edit: { roles: [] },
  actions: [{ label: 'Reset password', roles: [], run: r => formModal({ title: `Reset password – ${r.name}`, submitLabel: 'Reset',
    fields: [{ name: 'newPassword', label: 'New password', type: 'password', required: true, help: 'At least 8 characters, with a letter and a number' }],
    onSubmit: async (v, close) => { await api.post(`/users/${r.id}/reset-password`, v); toast('Password reset', 'success'); close(); } }) }],
});

/* ---------- settings ---------- */
export async function settingsPage(root) {
  setLoading(root);
  try {
    const { data } = await api.get('/settings');
    const editable = can([]);
    const form = makeForm([
      { name: 'company_name', label: 'Company name', required: true, disabled: !editable }, { name: 'company_phone', label: 'Phone', disabled: !editable },
      { name: 'currency', label: 'Currency (3 letters)', required: true, disabled: !editable }, { name: 'timezone', label: 'Time zone', required: true, disabled: !editable },
      { name: 'invoice_due_days', label: 'Default invoice due days', type: 'number', step: 1, min: 0, required: true, disabled: !editable },
      { name: 'company_address', label: 'Address', type: 'textarea', full: true, disabled: !editable },
      { name: 'invoice_footer', label: 'Invoice footer text', type: 'textarea', full: true, disabled: !editable },
    ], data, 'edit');
    root.replaceChildren(h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'System Settings'), h('div', { class: 'sub' }, editable ? 'Company details used on invoices and defaults' : 'View only – ask an Admin to change settings'))),
      h('div', { class: 'card' }, form.el, editable ? h('div', { style: 'margin-top:16px' }, h('button', { class: 'btn btn-primary', onClick: async () => {
        if (!form.validate()) return;
        const v = form.values('create');
        v.currency = String(v.currency).toUpperCase();
        for (const k of ['company_phone', 'company_address', 'invoice_footer']) if (v[k] === undefined) v[k] = '';
        try { const res = await api.put('/settings', v); state.settings = res.data; toast('Settings saved', 'success'); }
        catch (e) { toast(e.message, 'error'); }
      } }, 'Save settings')) : null));
  } catch (e) { root.replaceChildren(errorBox(e, () => settingsPage(root))); }
}

/* ---------- notifications ---------- */
const linkRoute = link => {
  const seg = String(link || '').split('/')[1];
  return { orders: '#/orders', purchase: '#/purchase' }[seg] || '#/dashboard';
};
const changed = () => window.dispatchEvent(new Event('notifications-changed'));

export const notificationsPage = crudPage({
  title: 'Notifications', endpoint: '/notifications', search: false, empty: 'You have no notifications', pageSize: 20,
  columns: [{ label: '', render: r => r.is_read ? '' : badge('New', 'confirmed') }, { label: 'Title', render: r => h('strong', {}, r.title) },
    { label: 'Message', key: 'message' }, { label: 'When', render: r => dt(r.created_at) }],
  filters: [{ name: 'unread', label: 'Show', type: 'select', options: [{ value: 'true', label: 'Unread only' }] }],
  actions: [{ label: 'Open', run: async (r, reload) => { if (!r.is_read) await api.post(`/notifications/${r.id}/read`); changed(); location.hash = linkRoute(r.link); } },
    { label: 'Mark read', show: r => !r.is_read, run: async (r, reload) => { await api.post(`/notifications/${r.id}/read`); changed(); reload(); } }],
  toolbar: [{ label: 'Mark all as read', run: async reload => { await api.post('/notifications/read-all'); changed(); reload(); } }],
});
