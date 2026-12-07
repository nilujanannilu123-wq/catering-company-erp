import { api } from '../api.js';
import { crudPage } from '../crud.js';
import { h, toast, badge, dt, today, yesNo, formModal, tabs } from '../ui.js';
import { loadActiveEmployees } from './hr.js';

const deliveries = crudPage({
  endpoint: '/deliveries', search: false, singular: 'delivery', empty: 'No deliveries',
  columns: [{ label: 'Delivery', key: 'delivery_no' }, { label: 'Order', key: 'order_no' }, { label: 'Customer', key: 'customer_name' },
    { label: 'Venue', key: 'venue' }, { label: 'Scheduled', render: r => dt(r.scheduled_at) }, { label: 'Vehicle', key: 'plate_no' },
    { label: 'Driver', key: 'driver_name' }, { label: 'Status', render: r => badge(r.status) }],
  filters: [{ name: 'status', label: 'Status', type: 'select', options: ['scheduled', 'out_for_delivery', 'delivered', 'failed'] }, { name: 'date', label: 'Date', type: 'date' }],
  fields: [
    { name: 'order_id', label: 'Order', type: 'select', numeric: true, required: true,
      load: async () => (await api.get('/orders', { limit: 100, sort: 'event_date' })).data.filter(o => ['confirmed', 'preparing', 'ready'].includes(o.status)).map(o => ({ value: o.id, label: `${o.order_no} – ${o.customer_name} (${o.event_date}, ${o.status})` })) },
    { name: 'vehicle_id', label: 'Vehicle', type: 'select', numeric: true, required: true,
      load: async () => (await api.get('/vehicles')).data.filter(v => v.is_active && v.status !== 'maintenance').map(v => ({ value: v.id, label: `${v.plate_no} (${v.type}, ${v.status.replace('_', ' ')})` })) },
    { name: 'driver_id', label: 'Driver (employee)', type: 'select', numeric: true, required: true, load: loadActiveEmployees },
    { name: 'scheduled_at', label: 'Delivery time', type: 'datetime-local', required: true }, { name: 'notes', label: 'Notes', type: 'textarea', full: true },
  ],
  create: { roles: ['Manager', 'Sales'], label: '+ Schedule delivery' },
  actions: [
    { label: 'Dispatch', class: 'btn-primary', roles: ['Manager', 'Sales'], show: r => r.status === 'scheduled', run: async (r, reload) => {
      try { await api.post(`/deliveries/${r.id}/dispatch`); toast('Out for delivery', 'success'); reload(); } catch (e) { toast(e.message, 'error'); } } },
    { label: 'Complete', class: 'btn-success', roles: ['Manager', 'Sales'], show: r => r.status === 'out_for_delivery', run: (r, reload) => formModal({ title: `Complete ${r.delivery_no}`,
      fields: [{ name: 'notes', label: 'Delivery notes (optional)', type: 'textarea', full: true }], submitLabel: 'Mark delivered',
      onSubmit: async (v, close) => { await api.post(`/deliveries/${r.id}/complete`, v); toast('Delivered – order closed, ready to invoice', 'success'); close(); reload(); } }) },
    { label: 'Failed', class: 'btn-danger', roles: ['Manager', 'Sales'], show: r => r.status === 'out_for_delivery', run: (r, reload) => formModal({ title: `Delivery failed – ${r.delivery_no}`,
      fields: [{ name: 'notes', label: 'Reason', type: 'textarea', required: true, full: true }], submitLabel: 'Record failure',
      onSubmit: async (v, close) => { await api.post(`/deliveries/${r.id}/fail`, v); toast('Recorded. The order stays ready; schedule a new delivery.', 'success'); close(); reload(); } }) },
  ],
});

const vehicles = crudPage({
  endpoint: '/vehicles', search: false, singular: 'vehicle', empty: 'No vehicles yet',
  columns: [{ label: 'Plate', key: 'plate_no' }, { label: 'Type', key: 'type' }, { label: 'Model', key: 'model' },
    { label: 'Status', render: r => badge(r.status) }, { label: 'Active', render: r => yesNo(r.is_active) }],
  filters: [{ name: 'status', label: 'Status', type: 'select', options: ['available', 'on_trip', 'maintenance'] }],
  fields: [
    { name: 'plate_no', label: 'Plate number', required: true }, { name: 'type', label: 'Type', required: true, default: 'van', nullable: false },
    { name: 'model', label: 'Model' }, { name: 'status', label: 'Status', type: 'select', options: ['available', 'maintenance'], default: 'available', nullable: false },
    { name: 'is_active', label: 'Active', type: 'checkbox', editOnly: true },
  ],
  create: { roles: ['Manager'], label: '+ New vehicle' }, edit: { roles: ['Manager'], show: r => r.status !== 'on_trip' },
});

export async function deliveryPage(root) {
  root.replaceChildren(h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Vehicles & Delivery'), h('div', { class: 'sub' }, 'Dispatch only works for orders the kitchen marked ready'))),
    tabs([{ id: 'del', label: 'Deliveries', render: deliveries }, { id: 'veh', label: 'Vehicles', render: vehicles }]));
}
