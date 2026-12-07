import { api } from './api.js';
import { can } from './state.js';
import { h, toast, setLoading, errorBox, dataTable, pager, formModal, confirmBox, resolveFields } from './ui.js';

// Config-driven list page: search, filters, sorting, pagination, add / edit / delete, row actions.
export function crudPage(cfg) {
  return async function render(root) {
    const st = { page: 1, q: '', filters: {}, sort: cfg.sort, dir: cfg.dir || 'asc' };
    for (const f of cfg.filters || []) if (f.default !== undefined) st.filters[f.name] = f.default;

    const tableBox = h('div', {});
    const pagerBox = h('div', {});
    const infoBox = h('div', { class: 'muted', style: 'margin-bottom:8px' });

    async function load() {
      setLoading(tableBox);
      try {
        const extra = cfg.extraQuery ? cfg.extraQuery() : {};
        const res = await api.get(cfg.endpoint, { q: st.q, page: st.page, limit: cfg.pageSize || 15,
          sort: st.sort, dir: st.sort ? st.dir : undefined, ...st.filters, ...extra });
        if (cfg.onLoaded) cfg.onLoaded(res, infoBox);
        const actions = [];
        if (cfg.edit && can(cfg.edit.roles)) actions.push({ label: cfg.edit.label || 'Edit', onClick: r => openForm(r), show: cfg.edit.show });
        for (const a of cfg.actions || []) if (can(a.roles)) actions.push({ label: a.label, class: a.class, show: a.show, onClick: r => a.run(r, load) });
        if (cfg.remove && can(cfg.remove.roles)) actions.push({ label: cfg.remove.label || 'Delete', class: 'btn-danger', show: cfg.remove.show, onClick: r => del(r) });
        tableBox.replaceChildren(dataTable(cfg.columns, res.data, { actions, sort: { key: st.sort, dir: st.dir }, empty: cfg.empty,
          onSort: key => { st.dir = st.sort === key && st.dir === 'asc' ? 'desc' : 'asc'; st.sort = key; st.page = 1; load(); } }));
        pagerBox.replaceChildren(res.meta ? pager(res.meta, p => { st.page = p; load(); })
          : h('div', { class: 'pager' }, h('span', {}, `${res.data.length} record(s)`)));
      } catch (e) { tableBox.replaceChildren(errorBox(e, load)); pagerBox.replaceChildren(); }
    }

    async function openForm(row) {
      const mode = row ? 'edit' : 'create';
      const fields = typeof cfg.fields === 'function' ? cfg.fields(mode) : cfg.fields;
      await formModal({
        title: row ? (cfg.edit.title || `Edit ${cfg.singular || 'record'}`) : (cfg.create.title || `Add ${cfg.singular || 'record'}`),
        fields, mode, wide: cfg.wide, values: row ? (cfg.prefill ? cfg.prefill(row) : row) : (cfg.defaults || {}),
        onSubmit: async (values, close) => {
          const payload = cfg.toPayload ? cfg.toPayload(values, mode, row) : values;
          let res;
          if (cfg.save) res = await cfg.save(mode, payload, row);
          else res = mode === 'edit' ? await api.put(`${cfg.endpoint}/${row.id}`, payload) : await api.post(cfg.endpoint, payload);
          toast(cfg.savedMessage || (mode === 'edit' ? 'Changes saved' : 'Created successfully'), 'success');
          close(); load();
          if (cfg.afterSave) cfg.afterSave(res, mode);
        },
      });
    }

    async function del(row) {
      const ok = await confirmBox(cfg.remove.confirm || 'Are you sure?', { okLabel: cfg.remove.label || 'Delete', danger: true });
      if (!ok) return;
      try { const res = await api.del(`${cfg.endpoint}/${row.id}`); toast(res.message || 'Done', 'success'); load(); }
      catch (e) { toast(e.message, 'error'); }
    }

    // ---- header, toolbar, filters ----
    const head = h('div', { class: 'page-head' },
      cfg.title ? h('div', {}, h('h1', {}, cfg.title), cfg.subtitle ? h('div', { class: 'sub' }, cfg.subtitle) : null) : null,
      h('span', { class: 'spacer' }));
    for (const t of cfg.toolbar || []) if (can(t.roles)) head.append(h('button', { class: 'btn btn-secondary', onClick: () => t.run(load) }, t.label));
    if (cfg.create && can(cfg.create.roles))
      head.append(h('button', { class: 'btn btn-primary', onClick: () => cfg.create.run ? cfg.create.run(load) : openForm() }, cfg.create.label || '+ Add'));

    const filterBar = h('div', { class: 'filters' });
    if (cfg.search !== false) {
      let timer;
      filterBar.append(h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Search'),
        h('input', { type: 'search', placeholder: cfg.searchPlaceholder || 'Search…',
          onInput: e => { clearTimeout(timer); timer = setTimeout(() => { st.q = e.target.value.trim(); st.page = 1; load(); }, 300); } })));
    }
    const filterDefs = await resolveFields(cfg.filters || []);
    for (const f of filterDefs) {
      const input = f.type === 'select'
        ? h('select', { onChange: e => { st.filters[f.name] = e.target.value; st.page = 1; load(); } },
            h('option', { value: '' }, 'All'), (f.options || []).map(o => typeof o === 'object' ? h('option', { value: String(o.value) }, o.label) : h('option', { value: o }, o)))
        : h('input', { type: f.type || 'text', value: st.filters[f.name] || '', onChange: e => { st.filters[f.name] = e.target.value; st.page = 1; load(); } });
      if (f.type === 'select' && st.filters[f.name] !== undefined) input.value = st.filters[f.name];
      filterBar.append(h('label', { class: 'field' }, h('span', { class: 'field-label' }, f.label), input));
    }

    root.replaceChildren(head, filterBar, infoBox, tableBox, pagerBox);
    await load();
  };
}
