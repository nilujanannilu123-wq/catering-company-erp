import { api } from '../api.js';
import { crudPage } from '../crud.js';
import { h, toast, badge, money, qty, dt, yesNo, formModal, tabs } from '../ui.js';
import { can } from '../state.js';

const itemsList = crudPage({
  endpoint: '/inventory/items', singular: 'inventory item', sort: 'name', searchPlaceholder: 'Name or SKU',
  columns: [
    { label: 'SKU', key: 'sku', sort: 'sku' }, { label: 'Item', key: 'name', sort: 'name' }, { label: 'Category', key: 'category', sort: 'category' },
    { label: 'On hand', align: 'right', sort: 'quantity_on_hand', render: r => `${qty(r.quantity_on_hand)} ${r.unit}` },
    { label: 'Reorder at', align: 'right', render: r => qty(r.reorder_level) },
    { label: 'Avg cost', align: 'right', sort: 'avg_cost', render: r => money(r.avg_cost) },
    { label: 'Stock value', align: 'right', render: r => money(r.stock_value) },
    { label: 'Level', render: r => r.is_low ? badge('Low', 'low') : badge('OK', 'yes') }, { label: 'Active', render: r => yesNo(r.is_active) },
  ],
  filters: [{ name: 'low', label: 'Stock level', type: 'select', options: [{ value: 'true', label: 'Low stock only' }] },
    { name: 'active', label: 'Status', type: 'select', options: [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }] }],
  fields: [
    { name: 'sku', label: 'SKU (optional, auto if empty)', createOnly: true, nullable: false }, { name: 'name', label: 'Item name', required: true },
    { name: 'category', label: 'Category' }, { name: 'unit', label: 'Unit (kg, l, pcs…)', required: true, default: 'kg', nullable: false },
    { name: 'reorder_level', label: 'Reorder level', type: 'number', step: '0.001', min: 0, default: 0 },
    { name: 'is_active', label: 'Active', type: 'checkbox', editOnly: true },
  ],
  create: { roles: ['Storekeeper', 'Manager'], label: '+ New item' }, edit: { roles: ['Storekeeper', 'Manager'] },
  actions: [
    { label: 'Use', roles: ['Storekeeper', 'Kitchen', 'Manager'], show: r => r.is_active, run: (r, reload) => formModal({ title: `Issue stock – ${r.name}`,
      fields: [{ name: 'quantity', label: `Quantity used (${r.unit})`, type: 'number', min: 0, required: true, help: `On hand: ${qty(r.quantity_on_hand)}` },
        { name: 'notes', label: 'Notes', type: 'textarea', full: true }], submitLabel: 'Issue',
      onSubmit: async (v, close) => { await api.post('/inventory/movements', { item_id: r.id, type: 'usage', ...v }); toast('Stock deducted', 'success'); close(); reload(); } }) },
    { label: 'Adjust', roles: ['Storekeeper', 'Manager'], show: r => r.is_active, run: (r, reload) => formModal({ title: `Adjust stock – ${r.name}`,
      fields: [{ name: 'quantity', label: `Change (+/- ${r.unit})`, type: 'number', required: true, help: 'Use a negative number to reduce stock' },
        { name: 'notes', label: 'Reason', type: 'textarea', required: true, full: true }], submitLabel: 'Apply',
      onSubmit: async (v, close) => { await api.post('/inventory/movements', { item_id: r.id, type: 'adjustment', ...v }); toast('Stock adjusted', 'success'); close(); reload(); } }) },
  ],
});

const movementsList = crudPage({
  endpoint: '/inventory/movements', search: false, empty: 'No stock movements yet',
  columns: [
    { label: 'When', render: r => dt(r.created_at) }, { label: 'Item', key: 'item_name' }, { label: 'SKU', key: 'sku' },
    { label: 'Type', render: r => badge(r.type, r.type === 'receipt' ? 'in' : r.type === 'usage' ? 'pending' : 'confirmed') },
    { label: 'Quantity', align: 'right', render: r => `${Number(r.quantity) > 0 ? '+' : ''}${qty(r.quantity)} ${r.unit}` },
    { label: 'Unit cost', align: 'right', render: r => money(r.unit_cost) }, { label: 'Reference', render: r => r.ref_type || '—' }, { label: 'Notes', key: 'notes' },
  ],
  filters: [{ name: 'type', label: 'Type', type: 'select', options: ['receipt', 'usage', 'adjustment'] }],
});

export async function inventoryPage(root) {
  root.replaceChildren(h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Inventory'), h('div', { class: 'sub' }, 'Stock levels are changed only by goods received, kitchen usage and adjustments'))),
    tabs([{ id: 'items', label: 'Items', render: itemsList }, { id: 'moves', label: 'Stock movements', render: movementsList }]));
}

export const suppliersPage = crudPage({
  title: 'Suppliers', subtitle: 'Vendors and payment terms', endpoint: '/suppliers', singular: 'supplier', sort: 'name',
  columns: [
    { label: 'Code', key: 'code', sort: 'code' }, { label: 'Name', key: 'name', sort: 'name' }, { label: 'Contact', key: 'contact_person' },
    { label: 'Phone', key: 'phone' }, { label: 'Terms (days)', align: 'right', key: 'payment_terms_days' }, { label: 'Status', render: r => yesNo(r.is_active) },
  ],
  filters: [{ name: 'active', label: 'Status', type: 'select', options: [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }] }],
  fields: [
    { name: 'name', label: 'Supplier name', required: true }, { name: 'contact_person', label: 'Contact person' },
    { name: 'phone', label: 'Phone' }, { name: 'email', label: 'Email', type: 'email' },
    { name: 'payment_terms_days', label: 'Payment terms (days)', type: 'number', step: 1, min: 0, default: 30, required: true },
    { name: 'is_active', label: 'Active', type: 'checkbox', editOnly: true },
    { name: 'address', label: 'Address', type: 'textarea', full: true },
  ],
  create: { roles: ['Storekeeper', 'Manager'], label: '+ New supplier' }, edit: { roles: ['Storekeeper', 'Manager'] },
  remove: { roles: ['Manager'], label: 'Deactivate', confirm: 'Deactivate this supplier?', show: r => r.is_active },
});
