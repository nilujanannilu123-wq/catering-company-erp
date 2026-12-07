import { api, setUnauthorizedHandler } from './api.js';
import { state, can } from './state.js';
import { h, icon, toast, formModal, modal, setLoading, errorBox } from './ui.js';
import { employeesPage, attendancePage, payrollPage } from './pages/hr.js';
import { customersPage, menuPage, ordersPage } from './pages/sales.js';
import { kitchenPage } from './pages/kitchen.js';
import { inventoryPage, suppliersPage } from './pages/inventory.js';
import { purchasePage } from './pages/purchase.js';
import { deliveryPage } from './pages/delivery.js';
import { invoicesPage, accountingPage, reportsPage } from './pages/finance.js';
import { dashboardPage, branchesPage, usersPage, settingsPage, notificationsPage } from './pages/admin.js';

// roles: undefined = everyone, [] = Admin only (Admin can open everything)
const ROUTES = [
  { path: 'dashboard', title: 'Dashboard', icon: 'home', group: 'Overview', render: dashboardPage },
  { path: 'employees', title: 'Employees', icon: 'user', group: 'Human Resources', roles: ['HR', 'Manager', 'Accountant'], render: employeesPage },
  { path: 'attendance', title: 'Attendance', icon: 'calendar', group: 'Human Resources', roles: ['HR', 'Manager'], render: attendancePage },
  { path: 'payroll', title: 'Payroll', icon: 'dollar', group: 'Human Resources', roles: ['HR', 'Accountant'], render: payrollPage },
  { path: 'customers', title: 'Customers', icon: 'users', group: 'Sales', roles: ['Sales', 'Manager', 'Accountant'], render: customersPage },
  { path: 'menu', title: 'Menu & Food', icon: 'book', group: 'Sales', roles: ['Sales', 'Manager', 'Kitchen', 'Accountant'], render: menuPage },
  { path: 'orders', title: 'Catering Orders', icon: 'cart', group: 'Sales', roles: ['Sales', 'Manager', 'Kitchen', 'Accountant'], render: ordersPage },
  { path: 'sales-report', title: 'Sales Summary', icon: 'chart', group: 'Sales', roles: ['Accountant', 'Manager'], render: reportsPage('sales') },
  { path: 'kitchen', title: 'Kitchen', icon: 'flame', group: 'Operations', roles: ['Kitchen', 'Manager', 'Sales'], render: kitchenPage },
  { path: 'inventory', title: 'Inventory', icon: 'package', group: 'Operations', roles: ['Storekeeper', 'Kitchen', 'Manager', 'Accountant'], render: inventoryPage },
  { path: 'suppliers', title: 'Suppliers', icon: 'truck', group: 'Operations', roles: ['Storekeeper', 'Manager', 'Accountant'], render: suppliersPage },
  { path: 'purchase', title: 'Purchasing', icon: 'clipboard', group: 'Operations', roles: ['Storekeeper', 'Kitchen', 'Manager', 'Accountant'], render: purchasePage },
  { path: 'delivery', title: 'Vehicles & Delivery', icon: 'truck', group: 'Operations', roles: ['Manager', 'Sales', 'Kitchen', 'Accountant'], render: deliveryPage },
  { path: 'invoices', title: 'Invoices & Billing', icon: 'file', group: 'Finance', roles: ['Accountant', 'Manager', 'Sales'], render: invoicesPage },
  { path: 'accounting', title: 'Accounting', icon: 'dollar', group: 'Finance', roles: ['Accountant', 'Manager'], render: accountingPage },
  { path: 'reports', title: 'Reports & Analytics', icon: 'chart', group: 'Finance', roles: ['Accountant', 'Manager'], render: reportsPage() },
  { path: 'branches', title: 'Branches', icon: 'pin', group: 'Administration', render: branchesPage },
  { path: 'users', title: 'Users & Roles', icon: 'shield', group: 'Administration', roles: [], render: usersPage },
  { path: 'settings', title: 'System Settings', icon: 'sliders', group: 'Administration', roles: ['Manager'], render: settingsPage },
  { path: 'notifications', title: 'Notifications', icon: 'bell', group: null, render: notificationsPage },
];

const rootEl = document.getElementById('root');
let pollTimer = null;
let bellBadge = null;

/* ---------- theme ---------- */
function toggleTheme() {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('theme', next);
  const btn = document.getElementById('theme-btn');
  if (btn) btn.replaceChildren(icon(next === 'dark' ? 'sun' : 'moon'));
}

/* ---------- login ---------- */
function showLogin(message) {
  clearInterval(pollTimer);
  const err = h('div', { class: 'login-error', role: 'alert' }, message || '');
  const email = h('input', { type: 'email', name: 'email', required: true, autocomplete: 'username', autofocus: true });
  const pass = h('input', { type: 'password', name: 'password', required: true, autocomplete: 'current-password' });
  const btn = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Sign in');
  const form = h('form', { class: 'login-card', onSubmit: async e => {
    e.preventDefault(); err.textContent = ''; btn.disabled = true;
    try { const r = await api.post('/auth/login', { email: email.value.trim(), password: pass.value }); state.user = r.data; await enterApp(); }
    catch (ex) { err.textContent = ex.message; btn.disabled = false; }
  } },
    h('h1', {}, 'CATERPRO ERP'), h('div', { class: 'muted' }, 'Sign in to continue'),
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Email'), email),
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Password'), pass), btn, err);
  rootEl.replaceChildren(h('div', { class: 'login-wrap' }, form));
}

/* ---------- shell ---------- */
function allowed(r) { return can(r.roles); }

function buildNav() {
  const nav = h('nav', { class: 'nav', 'aria-label': 'Main' });
  let group = null;
  for (const r of ROUTES) {
    if (!r.group || !allowed(r)) continue;
    if (r.group !== group) { group = r.group; nav.append(h('div', { class: 'nav-group' }, group)); }
    nav.append(h('a', { href: `#/${r.path}`, 'data-path': r.path }, icon(r.icon), h('span', {}, r.title)));
  }
  return nav;
}

async function refreshBell() {
  try {
    const { data } = await api.get('/notifications/unread-count');
    if (bellBadge) { bellBadge.textContent = data.unread > 99 ? '99+' : data.unread; bellBadge.style.display = data.unread ? '' : 'none'; }
  } catch { /* ignore */ }
}

function openProfile() {
  const u = state.user;
  modal({ title: 'My account', content: h('div', {},
    h('dl', { class: 'kv' }, h('dt', {}, 'Name'), h('dd', {}, u.name), h('dt', {}, 'Email'), h('dd', {}, u.email), h('dt', {}, 'Role'), h('dd', {}, u.role)),
    h('button', { class: 'btn btn-secondary', onClick: changePassword }, icon('key', 16), 'Change password')),
    actions: [{ label: 'Sign out', class: 'btn-danger', onClick: async close => { close(); await logout(); } }, { label: 'Close', onClick: c => c() }] });
}
function changePassword() {
  formModal({ title: 'Change password', submitLabel: 'Update password', fields: [
    { name: 'currentPassword', label: 'Current password', type: 'password', required: true, full: true },
    { name: 'newPassword', label: 'New password', type: 'password', required: true, full: true, help: 'At least 8 characters' }],
    onSubmit: async (v, close) => { await api.post('/auth/change-password', v); toast('Password updated', 'success'); close(); } });
}
async function logout() {
  try { await api.post('/auth/logout'); } catch { /* ignore */ }
  state.user = null; location.hash = ''; showLogin();
}

async function enterApp() {
  if (can(['Manager'])) { try { state.settings = (await api.get('/settings')).data; } catch { /* optional */ } }
  const page = h('main', { class: 'page', id: 'page' });
  const title = h('strong', { id: 'page-title' }, '');
  bellBadge = h('span', { class: 'badge-count', style: 'display:none' }, '0');
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  const app = h('div', { class: 'app', id: 'app' },
    h('aside', { class: 'sidebar' }, h('div', { class: 'brand' }, h('span', { class: 'logo' }, icon('flame', 18)), 'CATERPRO'), buildNav()),
    h('div', { class: 'scrim', onClick: () => app.classList.remove('nav-open') }),
    h('div', { class: 'main' },
      h('header', { class: 'topbar' },
        h('button', { class: 'btn btn-icon menu-btn', 'aria-label': 'Menu', onClick: () => app.classList.toggle('nav-open') }, icon('menu')), title, h('span', { class: 'spacer' }),
        h('button', { class: 'btn btn-icon', id: 'theme-btn', 'aria-label': 'Toggle light/dark mode', onClick: toggleTheme }, icon(dark ? 'sun' : 'moon')),
        h('button', { class: 'btn btn-icon', 'aria-label': 'Notifications', onClick: () => { location.hash = '#/notifications'; } }, icon('bell'), bellBadge),
        h('button', { class: 'btn btn-secondary', onClick: openProfile }, icon('user', 16), state.user.name)),
      page));
  rootEl.replaceChildren(app);
  window.addEventListener('notifications-changed', refreshBell);
  clearInterval(pollTimer); pollTimer = setInterval(refreshBell, 60000); refreshBell();
  if (!location.hash || location.hash === '#/') location.hash = '#/dashboard';
  await route();
}

/* ---------- router ---------- */
async function route() {
  if (!state.user) return;
  const path = (location.hash.replace(/^#\/?/, '') || 'dashboard').split('?')[0];
  const r = ROUTES.find(x => x.path === path) || ROUTES[0];
  const page = document.getElementById('page');
  if (!page) return;
  document.getElementById('page-title').textContent = r.title;
  document.title = `${r.title} · CATERPRO`;
  document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('active', a.dataset.path === r.path));
  document.getElementById('app').classList.remove('nav-open');
  document.getElementById('modal-root').replaceChildren();   // close any open dialog when the page changes
  if (!allowed(r)) { page.replaceChildren(h('div', { class: 'card error-box' }, 'You do not have access to this page.')); return; }
  const box = h('div', {});
  page.replaceChildren(box);
  setLoading(box);
  try { await r.render(box); }
  catch (e) { box.replaceChildren(errorBox(e, route)); }
}
window.addEventListener('hashchange', route);

/* ---------- start ---------- */
setUnauthorizedHandler(() => { if (state.user) { state.user = null; showLogin('Your session has expired. Please sign in again.'); } });

(async function start() {
  try { const r = await api.get('/auth/me'); state.user = r.data; await enterApp(); }
  catch { showLogin(); }
})();
