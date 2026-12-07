import { api } from '../api.js';
import { can } from '../state.js';
import { crudPage } from '../crud.js';
import { h, toast, badge, money, qty, hm, dateStr, today, formModal, modal, setLoading, errorBox, dataTable, confirmBox } from '../ui.js';

const loadBranches = async () => (await api.get('/branches')).data.map(b => ({ value: b.id, label: `${b.code} – ${b.name}` }));
const loadDepartments = async () => (await api.get('/departments')).data.map(d => ({ value: d.id, label: d.name }));
const loadActiveEmployees = async () => (await api.get('/employees', { status: 'active', limit: 100, sort: 'name' })).data
  .map(e => ({ value: e.id, label: `${e.emp_code} – ${e.name}` }));
export { loadActiveEmployees };

export const employeesPage = crudPage({
  title: 'Employees', subtitle: 'Staff records, salaries and departments', endpoint: '/employees', singular: 'employee',
  sort: 'emp_code', searchPlaceholder: 'Name, code or phone',
  columns: [
    { label: 'Code', key: 'emp_code', sort: 'emp_code' }, { label: 'Name', key: 'name', sort: 'name' },
    { label: 'Department', key: 'department' }, { label: 'Designation', key: 'designation' },
    { label: 'Hired', key: 'hire_date', sort: 'hire_date' },
    { label: 'Basic (KWD)', align: 'right', sort: 'basic_salary', render: r => money(r.basic_salary) },
    { label: 'Allowances', align: 'right', render: r => money(r.allowances) },
    { label: 'Status', render: r => badge(r.status) },
  ],
  filters: [
    { name: 'status', label: 'Status', type: 'select', options: ['active', 'inactive', 'terminated'] },
    { name: 'department_id', label: 'Department', type: 'select', load: loadDepartments },
  ],
  fields: [
    { name: 'emp_code', label: 'Employee code', required: true }, { name: 'name', label: 'Full name', required: true },
    { name: 'email', label: 'Email', type: 'email' }, { name: 'phone', label: 'Phone' },
    { name: 'department_id', label: 'Department', type: 'select', load: loadDepartments, numeric: true },
    { name: 'designation', label: 'Designation' },
    { name: 'branch_id', label: 'Branch', type: 'select', load: loadBranches, numeric: true },
    { name: 'hire_date', label: 'Hire date', type: 'date', required: true, default: today() },
    { name: 'basic_salary', label: 'Basic salary (KWD)', type: 'number', step: '0.001', min: 0, required: true },
    { name: 'allowances', label: 'Allowances (KWD)', type: 'number', step: '0.001', min: 0, default: 0 },
    { name: 'status', label: 'Status', type: 'select', options: ['active', 'inactive', 'terminated'], required: true, default: 'active' },
  ],
  create: { roles: ['HR'], label: '+ New employee' }, edit: { roles: ['HR'] },
  remove: { roles: ['HR'], label: 'Terminate', confirm: 'Mark this employee as terminated? Payroll and attendance history is kept.', show: r => r.status !== 'terminated' },
  toolbar: [{ label: '+ Department', roles: ['HR'], run: reload => formModal({ title: 'New department', fields: [{ name: 'name', label: 'Department name', required: true }],
    onSubmit: async (v, close) => { await api.post('/departments', v); toast('Department added', 'success'); close(); reload(); } }) }],
});

export const attendancePage = crudPage({
  title: 'Attendance', subtitle: 'Daily attendance. Saving again for the same employee and date updates the record.',
  endpoint: '/attendance', singular: 'attendance', search: false,
  filters: [{ name: 'date', label: 'Date', type: 'date', default: today() }],
  columns: [
    { label: 'Date', key: 'work_date' }, { label: 'Code', key: 'emp_code' }, { label: 'Employee', key: 'employee_name' },
    { label: 'Status', render: r => badge(r.status) }, { label: 'In', render: r => hm(r.check_in) }, { label: 'Out', render: r => hm(r.check_out) },
    { label: 'Hours', align: 'right', render: r => qty(r.hours_worked) }, { label: 'Notes', key: 'notes' },
  ],
  fields: [
    { name: 'employee_id', label: 'Employee', type: 'select', load: loadActiveEmployees, numeric: true, required: true },
    { name: 'work_date', label: 'Date', type: 'date', required: true, default: today() },
    { name: 'status', label: 'Status', type: 'select', options: ['present', 'late', 'absent', 'leave', 'holiday'], required: true, default: 'present' },
    { name: 'check_in', label: 'Check in', type: 'time' }, { name: 'check_out', label: 'Check out', type: 'time' },
    { name: 'notes', label: 'Notes', type: 'textarea', full: true },
  ],
  create: { roles: ['HR', 'Manager'], label: '+ Mark attendance' }, edit: { roles: ['HR', 'Manager'] },
  save: (mode, payload) => api.post('/attendance', payload),
  prefill: r => ({ ...r, work_date: r.work_date }),
});

/* ---------- payroll ---------- */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export async function payrollPage(root) {
  const box = h('div', {});
  async function load() {
    setLoading(box);
    try {
      const res = await api.get('/payroll/runs');
      box.replaceChildren(dataTable([
        { label: 'Period', render: r => `${MONTHS[r.month - 1]} ${r.year}` }, { label: 'Status', render: r => badge(r.status) },
        { label: 'Employees', align: 'right', key: 'employees' }, { label: 'Total net pay (KWD)', align: 'right', render: r => money(r.total_net) },
        { label: 'Paid on', render: r => dateStr(r.paid_at) },
      ], res.data, { actions: [{ label: 'Open', onClick: r => openRun(r.id) }], empty: 'No payroll runs yet' }));
    } catch (e) { box.replaceChildren(errorBox(e, load)); }
  }

  async function openRun(id) {
    const content = h('div', {});
    const m = modal({ title: 'Payroll', content, wide: true, actions: [{ label: 'Close', onClick: c => c() }] });
    async function refresh() {
      setLoading(content);
      try {
        const { data: run } = await api.get(`/payroll/runs/${id}`);
        const total = run.items.reduce((s, i) => s + Math.round(Number(i.net_pay) * 1000), 0) / 1000;
        const canEdit = run.status === 'draft' && can(['HR']);
        const btns = h('div', { style: 'display:flex;gap:8px;margin-bottom:12px;align-items:center' },
          badge(run.status), h('strong', {}, `${MONTHS[run.month - 1]} ${run.year} – total ${money(total)} KWD`), h('span', { style: 'flex:1' }),
          run.status === 'draft' && can(['Accountant']) ? h('button', { class: 'btn btn-primary', onClick: () => act('approve', 'Approve this payroll? Deductions can no longer be edited.') }, 'Approve') : null,
          run.status === 'approved' && can(['Accountant']) ? h('button', { class: 'btn btn-success', onClick: () => act('pay', 'Mark salaries as paid today?') }, 'Mark as paid') : null);
        content.replaceChildren(btns, dataTable([
          { label: 'Code', key: 'emp_code' }, { label: 'Employee', key: 'employee_name' },
          { label: 'Present', align: 'right', key: 'present_days' }, { label: 'Absent', align: 'right', key: 'absent_days' },
          { label: 'Basic', align: 'right', render: r => money(r.basic) }, { label: 'Allow.', align: 'right', render: r => money(r.allowances) },
          { label: 'OT hrs', align: 'right', render: r => qty(r.overtime_hours) }, { label: 'OT pay', align: 'right', render: r => money(r.overtime_pay) },
          { label: 'Absence ded.', align: 'right', render: r => money(r.absence_deduction) }, { label: 'Other ded.', align: 'right', render: r => money(r.other_deductions) },
          { label: 'Net pay', align: 'right', render: r => h('strong', {}, money(r.net_pay)) },
        ], run.items, canEdit ? { actions: [{ label: 'Deductions', onClick: r => editDeduction(r) }] } : {}));
      } catch (e) { content.replaceChildren(errorBox(e, refresh)); }
    }
    async function act(kind, msg) {
      if (!(await confirmBox(msg))) return;
      try { await api.post(`/payroll/runs/${id}/${kind}`); toast('Payroll updated', 'success'); await refresh(); load(); }
      catch (e) { toast(e.message, 'error'); }
    }
    function editDeduction(item) {
      formModal({ title: `Other deductions – ${item.employee_name}`, fields: [{ name: 'other_deductions', label: 'Other deductions (KWD)', type: 'number', step: '0.001', min: 0, required: true }],
        values: { other_deductions: item.other_deductions },
        onSubmit: async (v, close) => { await api.patch(`/payroll/items/${item.id}`, v); toast('Net pay recalculated', 'success'); close(); refresh(); } });
    }
    refresh();
    return m;
  }

  const head = h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Payroll'), h('div', { class: 'sub', }, 'Monthly salary runs built from employees and attendance')), h('span', { class: 'spacer' }),
    can(['HR']) ? h('button', { class: 'btn btn-primary', onClick: () => formModal({ title: 'Generate payroll',
      fields: [
        { name: 'month', label: 'Month', type: 'select', options: MONTHS.map((m, i) => ({ value: i + 1, label: m })), numeric: true, required: true, default: new Date().getMonth() + 1 },
        { name: 'year', label: 'Year', type: 'number', step: 1, required: true, default: new Date().getFullYear() }],
      submitLabel: 'Generate', onSubmit: async (v, close) => { const r = await api.post('/payroll/runs', v); toast('Draft payroll generated', 'success'); close(); load(); openRun(r.data.id); } }) }, '+ Generate payroll') : null);
  root.replaceChildren(head, box);
  await load();
}
