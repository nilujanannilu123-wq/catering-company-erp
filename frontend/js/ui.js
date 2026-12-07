// Small DOM toolkit. All text is inserted with textContent, never innerHTML (no XSS from data).
const SVG_NS = 'http://www.w3.org/2000/svg';

function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k === null || k === undefined || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  let value;
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'value') value = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  append(el, kids);
  if (value !== undefined) el.value = value;   // after children so <select> options exist
  return el;
}

export function svg(tag, attrs, ...kids) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
  append(el, kids);
  return el;
}

/* ---------- icons ---------- */
const ICONS = {
  home: 'M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z|M9 22V12h6v10',
  users: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2|M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8|M23 21v-2a4 4 0 0 0-3-3.87|M16 3.13a4 4 0 0 1 0 7.75',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2|M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  calendar: 'M3 4h18v18H3z|M16 2v4|M8 2v4|M3 10h18',
  dollar: 'M12 1v22|M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20|M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z',
  package: 'M16.5 9.4l-9-5.19|M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z|M3.27 6.96L12 12.01l8.73-5.05|M12 22.08V12',
  truck: 'M1 3h15v13H1z|M16 8h4l3 3v5h-7V8z|M5.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5|M18.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z|M14 2v6h6|M16 13H8|M16 17H8|M10 9H8',
  chart: 'M12 20V10|M18 20V4|M6 20v-4',
  sliders: 'M4 21v-7|M4 10V3|M12 21v-9|M12 8V3|M20 21v-5|M20 12V3|M1 14h6|M9 8h6|M17 16h6',
  bell: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9|M13.73 21a2 2 0 0 1-3.46 0',
  cart: 'M9 22a1 1 0 1 0 0-2 1 1 0 0 0 0 2|M20 22a1 1 0 1 0 0-2 1 1 0 0 0 0 2|M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6',
  flame: 'M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z',
  pin: 'M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z|M12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  moon: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10|M12 1v2|M12 21v2|M4.22 4.22l1.42 1.42|M18.36 18.36l1.42 1.42|M1 12h2|M21 12h2|M4.22 19.78l1.42-1.42|M18.36 5.64l1.42-1.42',
  menu: 'M3 12h18|M3 6h18|M3 18h18',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4|M16 17l5-5-5-5|M21 12H9',
  clipboard: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2|M9 2h6v4H9z',
  key: 'M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.78 7.78 5.5 5.5 0 0 1 7.78-7.78zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4',
};
export function icon(name, size = 18) {
  const s = svg('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
    'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' });
  for (const d of (ICONS[name] || '').split('|')) if (d) s.append(svg('path', { d }));
  return s;
}

/* ---------- formatting ---------- */
export const money = n => (n === null || n === undefined || n === '') ? '—' : Number(n).toFixed(3);
export const qty = n => (n === null || n === undefined) ? '—' : String(Number(Number(n).toFixed(3)));
export const today = () => new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);   // Kuwait date
export const monthStart = () => today().slice(0, 8) + '01';
export function dateStr(s) {
  if (!s) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return new Date(s).toLocaleDateString('en-GB', { timeZone: 'Asia/Kuwait' });
}
export function dt(s) {
  if (!s) return '—';
  return new Date(s).toLocaleString('en-GB', { timeZone: 'Asia/Kuwait', dateStyle: 'short', timeStyle: 'short' });
}
export const hm = s => s ? String(s).slice(0, 5) : '—';
export const badge = (text, cls) => h('span', { class: `badge badge-${cls || String(text).toLowerCase()}` }, String(text).replace(/_/g, ' '));
export const yesNo = v => badge(v ? 'Active' : 'Inactive', v ? 'active' : 'inactive');

/* ---------- feedback ---------- */
export function toast(message, type = 'info') {
  const t = h('div', { class: `toast toast-${type}`, role: 'status' }, message);
  document.getElementById('toasts').append(t);
  setTimeout(() => t.classList.add('out'), 3500);
  setTimeout(() => t.remove(), 4000);
}

export function setLoading(el) {
  el.replaceChildren(h('div', { class: 'loading' }, h('div', { class: 'spinner' }), 'Loading…'));
}
export function errorBox(err, retry) {
  return h('div', { class: 'error-box' }, h('p', {}, err.message || 'Something went wrong'),
    retry ? h('button', { class: 'btn btn-secondary', onClick: retry }, 'Try again') : null);
}

export function modal({ title, content, actions = [], wide = false, onClose }) {
  const root = document.getElementById('modal-root');
  const onKey = e => { if (e.key === 'Escape') close(); };
  function close() {
    backdrop.remove(); document.removeEventListener('keydown', onKey); if (onClose) onClose();
  }
  const footer = actions.length ? h('div', { class: 'modal-footer no-print' }, actions.map(a => {
    const btn = h('button', { class: 'btn ' + (a.class || 'btn-secondary'), type: 'button' }, a.label);
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try { await a.onClick(close); } finally { btn.disabled = false; }
    });
    return btn;
  })) : null;
  const body = h('div', { class: 'modal-body' }, content);
  const backdrop = h('div', { class: 'modal-backdrop' },
    h('div', { class: 'modal' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'modal-head' }, h('h2', {}, title),
        h('button', { class: 'btn btn-icon no-print', type: 'button', 'aria-label': 'Close', onClick: close }, '✕')),
      body, footer));
  root.append(backdrop);
  document.addEventListener('keydown', onKey);
  const first = backdrop.querySelector('input:not([disabled]), select:not([disabled]), textarea');
  if (first) first.focus();
  return { close, body, el: backdrop };
}

export function confirmBox(message, { okLabel = 'Confirm', danger = false } = {}) {
  return new Promise(resolve => {
    let done = false;
    const finish = v => { if (!done) { done = true; resolve(v); } };
    modal({ title: 'Please confirm', content: h('p', {}, message),
      actions: [
        { label: 'Cancel', onClick: c => { finish(false); c(); } },
        { label: okLabel, class: danger ? 'btn-danger' : 'btn-primary', onClick: c => { finish(true); c(); } },
      ], onClose: () => finish(false) });
  });
}

/* ---------- forms ---------- */
function toLocalInput(v) {
  if (!v) return '';
  const d = new Date(v); if (isNaN(d)) return '';
  const k = new Date(d.getTime() + 3 * 3600 * 1000);          // show Kuwait time
  return k.toISOString().slice(0, 16);
}

export async function resolveFields(fields) {
  return Promise.all(fields.map(async f => {
    if (!f.load) return f;
    let options = [];
    try { options = await f.load(); } catch { /* user may not have read access: leave empty */ }
    return { ...f, options };
  }));
}

export function makeForm(fields, values = {}, mode = 'create') {
  const inputs = {}; const errEls = {}; const labels = {};
  const active = fields.filter(f => !(f.editOnly && mode !== 'edit') && !(f.createOnly && mode !== 'create'));
  const grid = h('div', { class: 'form-grid' });

  for (const f of active) {
    const raw = values[f.name];
    const val = raw === undefined || raw === null ? (f.default ?? '') : raw;
    let input;
    if (f.type === 'select') {
      input = h('select', { name: f.name, disabled: f.disabled },
        h('option', { value: '' }, f.placeholder || '— Select —'),
        (f.options || []).map(o => {
          const isObj = typeof o === 'object';
          return h('option', { value: String(isObj ? o.value : o) }, isObj ? o.label : o);
        }));
      input.value = String(val);
    } else if (f.type === 'textarea') {
      input = h('textarea', { name: f.name, rows: f.rows || 3, placeholder: f.placeholder, disabled: f.disabled });
      input.value = val;
    } else if (f.type === 'checkbox') {
      input = h('input', { type: 'checkbox', name: f.name, disabled: f.disabled });
      input.checked = raw === undefined || raw === null ? !!f.default : !!raw;
    } else {
      input = h('input', { type: f.type || 'text', name: f.name, placeholder: f.placeholder, disabled: f.disabled,
        step: f.type === 'number' ? (f.step || 'any') : undefined, min: f.min, max: f.max,
        autocomplete: f.type === 'password' ? 'new-password' : 'off' });
      input.value = f.type === 'time' ? String(val).slice(0, 5)
        : f.type === 'date' ? String(val).slice(0, 10)
        : f.type === 'datetime-local' ? toLocalInput(val) : val;
    }
    inputs[f.name] = input;
    errEls[f.name] = h('span', { class: 'err' });
    labels[f.name] = h('label', { class: 'field' + (f.full ? ' full' : '') + (f.type === 'checkbox' ? ' check' : '') },
      f.type === 'checkbox' ? [input, h('span', {}, f.label)] : [
        h('span', { class: 'field-label' }, f.label, f.required ? h('em', {}, ' *') : null), input,
        f.help ? h('small', {}, f.help) : null],
      errEls[f.name]);
    grid.append(labels[f.name]);
  }

  const isEmpty = f => { const el = inputs[f.name]; return f.type !== 'checkbox' && String(el.value).trim() === ''; };

  return {
    el: grid, inputs,
    validate() {
      let ok = true;
      for (const f of active) {
        const bad = f.required && isEmpty(f);
        labels[f.name].classList.toggle('invalid', bad);
        errEls[f.name].textContent = bad ? 'Required' : '';
        if (bad) ok = false;
      }
      return ok;
    },
    setErrors(list) {
      for (const e of list || []) {
        const key = String(e.field || '').split('.')[0];
        if (labels[key]) { labels[key].classList.add('invalid'); errEls[key].textContent = e.message; }
      }
    },
    values(m = mode) {
      const out = {};
      for (const f of active) {
        const el = inputs[f.name];
        if (f.type === 'checkbox') { out[f.name] = el.checked; continue; }
        let v = String(el.value).trim();
        if (v === '') {
          if (f.required) out[f.name] = '';
          else if (m === 'edit' && f.nullable !== false && f.type !== 'number') out[f.name] = null;
          continue;                                   // optional + empty on create: omit
        }
        if (f.type === 'number' || f.numeric) v = Number(v);
        else if (f.type === 'datetime-local') v = new Date(v + ':00+03:00').toISOString();
        out[f.name] = v;
      }
      return out;
    },
  };
}

// Modal with a form; onSubmit(values, close) may throw ApiError to show server messages.
export async function formModal({ title, fields, values = {}, mode = 'create', submitLabel = 'Save', wide = false, extra, onSubmit }) {
  const resolved = await resolveFields(fields);
  const form = makeForm(resolved, values, mode);
  const content = h('form', { novalidate: true, onSubmit: e => e.preventDefault() }, form.el, extra || null);
  return modal({ title, content, wide, actions: [
    { label: 'Cancel', onClick: c => c() },
    { label: submitLabel, class: 'btn-primary', onClick: async close => {
      if (!form.validate()) { toast('Please fill the required fields', 'error'); return; }
      try { await onSubmit(form.values(mode), close); }
      catch (err) { if (err.errors) form.setErrors(err.errors); toast(err.message || 'Action failed', 'error'); }
    } },
  ] });
}

// Rows of "item + quantity (+ cost)". Used by orders, purchase, recipes.
export function lineItems({ options, qtyLabel = 'Quantity', costLabel, showPrice = false, initial = [], onChange }) {
  const rowsEl = h('div', {});
  const rows = [];
  const changed = () => { if (onChange) onChange(); };

  function addRow(init = {}) {
    const sel = h('select', {}, h('option', { value: '' }, '— Select item —'),
      options.map(o => h('option', { value: String(o.value) }, o.label)));
    sel.value = init.value ? String(init.value) : '';
    const q = h('input', { type: 'number', step: 'any', min: '0', placeholder: qtyLabel });
    if (init.qty !== undefined) q.value = init.qty;
    const c = costLabel ? h('input', { type: 'number', step: '0.001', min: '0', placeholder: costLabel }) : null;
    if (c && init.cost !== undefined) c.value = init.cost;
    const priceEl = h('small', { class: 'muted' });
    const find = () => options.find(o => String(o.value) === sel.value);
    sel.addEventListener('change', () => {
      const o = find();
      if (c && o && o.price !== undefined && c.value === '') c.value = o.price;
      if (showPrice) priceEl.textContent = o && o.price !== undefined ? `@ ${money(o.price)}` : '';
      changed();
    });
    q.addEventListener('input', changed); if (c) c.addEventListener('input', changed);
    if (showPrice && find()) priceEl.textContent = `@ ${money(find().price)}`;
    const row = { sel, q, c, find };
    const el = h('div', { class: 'line-row' + (costLabel ? '' : ' no-cost') },
      h('div', {}, sel, showPrice ? priceEl : null), q, c,
      h('button', { class: 'btn btn-sm btn-secondary', type: 'button', 'aria-label': 'Remove line',
        onClick: () => { rows.splice(rows.indexOf(row), 1); el.remove(); changed(); } }, '✕'));
    row.el = el; rows.push(row); rowsEl.append(el);
  }

  (initial.length ? initial : [{}]).forEach(addRow);
  const el = h('div', {}, rowsEl,
    h('button', { class: 'btn btn-sm btn-secondary', type: 'button', onClick: () => addRow() }, '+ Add line'));

  return {
    el,
    getLines: () => rows.map(r => ({ value: Number(r.sel.value), qty: Number(r.q.value), cost: r.c && r.c.value !== '' ? Number(r.c.value) : undefined }))
      .filter(l => l.value && l.qty > 0),
    total: () => rows.reduce((s, r) => {
      const o = r.find(); const n = Number(r.q.value);
      return o && o.price !== undefined && n > 0 ? s + Math.round(n * Number(o.price) * 1000) : s;
    }, 0) / 1000,
  };
}

/* ---------- tables ---------- */
export function dataTable(columns, rows, { actions = [], sort, onSort, empty = 'No records found' } = {}) {
  const head = h('tr', {},
    columns.map(c => {
      const th = h('th', { class: c.align === 'right' ? 'num' : '' }, c.label);
      if (c.sort && onSort) {
        th.classList.add('sortable'); th.addEventListener('click', () => onSort(c.sort));
        if (sort && sort.key === c.sort) th.append(' ', sort.dir === 'desc' ? '▼' : '▲');
      }
      return th;
    }), actions.length ? h('th', {}, '') : null);
  const body = rows.length ? rows.map(r => h('tr', {},
    columns.map(c => h('td', { class: (c.align === 'right' ? 'num ' : '') + (c.class || '') },
      c.render ? c.render(r) : (r[c.key] === null || r[c.key] === undefined || r[c.key] === '' ? '—' : r[c.key]))),
    actions.length ? h('td', { class: 'row-actions' }, actions.filter(a => !a.show || a.show(r)).map(a =>
      h('button', { class: 'btn btn-sm ' + (a.class || 'btn-secondary'), onClick: () => a.onClick(r) }, a.label))) : null))
    : [h('tr', {}, h('td', { colspan: columns.length + (actions.length ? 1 : 0), class: 'empty' }, empty))];
  return h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('thead', {}, head), h('tbody', {}, body)));
}

export function pager(meta, onPage) {
  if (!meta) return h('div', {});
  const pages = Math.max(1, Math.ceil(meta.total / meta.limit));
  const from = meta.total ? (meta.page - 1) * meta.limit + 1 : 0;
  const to = Math.min(meta.total, meta.page * meta.limit);
  return h('div', { class: 'pager' }, h('span', {}, `Showing ${from}–${to} of ${meta.total}`),
    pages > 1 ? h('span', {},
      h('button', { class: 'btn btn-sm btn-secondary', disabled: meta.page <= 1, onClick: () => onPage(meta.page - 1) }, '‹ Prev'),
      ` Page ${meta.page} / ${pages} `,
      h('button', { class: 'btn btn-sm btn-secondary', disabled: meta.page >= pages, onClick: () => onPage(meta.page + 1) }, 'Next ›')) : null);
}

export function tabs(items, initialId) {
  const visible = items.filter(i => i.show !== false);
  const bar = h('div', { class: 'tabs', role: 'tablist' });
  const panel = h('div', {});
  const btns = {};
  async function select(id) {
    for (const k in btns) btns[k].classList.toggle('active', k === id);
    setLoading(panel);
    const item = visible.find(i => i.id === id);
    try { const box = h('div', {}); await item.render(box); panel.replaceChildren(box); }
    catch (e) { panel.replaceChildren(errorBox(e, () => select(id))); }
  }
  for (const i of visible) {
    btns[i.id] = h('button', { class: 'tab', role: 'tab', onClick: () => select(i.id) }, i.label);
    bar.append(btns[i.id]);
  }
  if (visible.length) select(visible.some(i => i.id === initialId) ? initialId : visible[0].id);
  return h('div', {}, bar, panel);
}

export const kpi = (label, value, sub, tone) =>
  h('div', { class: 'kpi ' + (tone || '') }, h('div', { class: 'label' }, label), h('div', { class: 'value' }, value),
    sub ? h('div', { class: 'sub' }, sub) : null);

/* ---------- charts (plain SVG, no library) ---------- */
export function barChart(data, { format = v => v, height = 220 } = {}) {
  if (!data.length) return h('p', { class: 'muted' }, 'No data for this period');
  const W = Math.max(560, data.length * 64), pad = { t: 24, r: 10, b: 38, l: 10 };
  const max = Math.max(...data.map(d => d.value), 1);
  const bw = (W - pad.l - pad.r) / data.length;
  const s = svg('svg', { class: 'chart', viewBox: `0 0 ${W} ${height}`, role: 'img', style: `min-width:${W}px` });
  s.append(svg('line', { class: 'axis', x1: pad.l, x2: W - pad.r, y1: height - pad.b, y2: height - pad.b }));
  data.forEach((d, i) => {
    const bh = Math.max(d.value > 0 ? 2 : 0, (d.value / max) * (height - pad.t - pad.b));
    const x = pad.l + i * bw + bw * 0.18;
    s.append(svg('rect', { class: 'bar', x, y: height - pad.b - bh, width: bw * 0.64, height: bh, rx: 3 }),
      svg('text', { x: x + bw * 0.32, y: height - pad.b - bh - 5, 'text-anchor': 'middle' }, format(d.value)),
      svg('text', { x: x + bw * 0.32, y: height - pad.b + 15, 'text-anchor': 'middle' }, String(d.label).slice(0, 12)));
  });
  return h('div', { class: 'chart-scroll' }, s);
}

export function lineChart(data, { format = v => v, height = 220 } = {}) {
  if (!data.length) return h('p', { class: 'muted' }, 'No data for this period');
  const W = Math.max(560, data.length * 80), pad = { t: 24, r: 24, b: 38, l: 24 };
  const max = Math.max(...data.map(d => d.value), 1);
  const step = data.length > 1 ? (W - pad.l - pad.r) / (data.length - 1) : 0;
  const pts = data.map((d, i) => [pad.l + i * step, height - pad.b - (d.value / max) * (height - pad.t - pad.b)]);
  const s = svg('svg', { class: 'chart', viewBox: `0 0 ${W} ${height}`, role: 'img', style: `min-width:${W}px` });
  s.append(svg('line', { class: 'axis', x1: pad.l, x2: W - pad.r, y1: height - pad.b, y2: height - pad.b }),
    svg('polyline', { class: 'line', points: pts.map(p => p.join(',')).join(' ') }));
  data.forEach((d, i) => s.append(svg('circle', { class: 'dot', cx: pts[i][0], cy: pts[i][1], r: 4 }),
    svg('text', { x: pts[i][0], y: pts[i][1] - 9, 'text-anchor': 'middle' }, format(d.value)),
    svg('text', { x: pts[i][0], y: height - pad.b + 15, 'text-anchor': 'middle' }, String(d.label).slice(0, 12))));
  return h('div', { class: 'chart-scroll' }, s);
}
