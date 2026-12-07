import { api } from '../api.js';
import { can } from '../state.js';
import { h, toast, badge, money, qty, hm, dateStr, modal, makeForm, lineItems, dataTable, tabs, setLoading, errorBox, confirmBox } from '../ui.js';
import { openOrderView, showRequirements } from './sales.js';

export async function kitchenPage(root) {
  root.replaceChildren(h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Kitchen'), h('div', { class: 'sub' }, 'Production board and recipes'))),
    tabs([
      { id: 'board', label: 'Production board', render: renderBoard },
      { id: 'recipes', label: 'Recipes', render: renderRecipes, show: can(['Kitchen', 'Manager', 'Storekeeper']) },
    ]));
}

async function renderBoard(box) {
  async function load() {
    setLoading(box);
    try {
      const { data } = await api.get('/kitchen/board');
      if (!data.length) { box.replaceChildren(h('div', { class: 'card muted' }, 'No orders waiting for the kitchen.')); return; }
      box.replaceChildren(h('div', { class: 'cards' }, data.map(o => h('div', { class: 'card order-card' },
        h('div', { class: 'row' }, h('strong', {}, o.order_no), badge(o.status)),
        h('div', { class: 'muted' }, `${dateStr(o.event_date)} ${o.event_time ? hm(o.event_time) : ''} · ${o.guests} guests`),
        h('div', { class: 'muted' }, o.customer_name),
        h('ul', {}, o.items.map(i => h('li', {}, `${qty(i.quantity)} × ${i.item}`))),
        h('div', { class: 'actions' },
          h('button', { class: 'btn btn-sm btn-secondary', onClick: () => openOrderView(o.id, load) }, 'Details'),
          o.status === 'confirmed' && can(['Kitchen', 'Manager']) ? h('button', { class: 'btn btn-sm btn-secondary', onClick: () => showRequirements(o.id) }, 'Check stock') : null,
          o.status === 'confirmed' && can(['Kitchen', 'Manager']) ? h('button', { class: 'btn btn-sm btn-primary', onClick: () => start(o) }, 'Start') : null,
          o.status === 'preparing' && can(['Kitchen', 'Manager']) ? h('button', { class: 'btn btn-sm btn-success', onClick: () => ready(o) }, 'Mark ready') : null)))));
    } catch (e) { box.replaceChildren(errorBox(e, load)); }
  }
  async function start(o) {
    if (!(await confirmBox(`Start ${o.order_no}? Ingredients will be deducted from stock.`, { okLabel: 'Start' }))) return;
    try {
      const { data } = await api.post(`/kitchen/orders/${o.id}/start`);
      toast(`Started – ${data.issued.length} ingredient(s) issued`, 'success');
      if (data.items_without_recipe.length) toast(`No recipe for: ${data.items_without_recipe.join(', ')}`, 'info');
      load();
    } catch (e) { toast(e.message, 'error'); }
  }
  async function ready(o) {
    try { await api.post(`/orders/${o.id}/status`, { status: 'ready' }); toast(`${o.order_no} is ready`, 'success'); load(); }
    catch (e) { toast(e.message, 'error'); }
  }
  await load();
}

async function renderRecipes(box) {
  async function load() {
    setLoading(box);
    try {
      const { data } = await api.get('/kitchen/recipes');
      box.replaceChildren(dataTable([
        { label: 'Dish', key: 'menu_item' }, { label: 'Recipe', render: r => r.recipe_id ? badge('Defined', 'yes') : badge('Missing', 'pending') },
        { label: 'Yield (portions)', align: 'right', render: r => r.recipe_id ? qty(r.yield_portions) : '—' },
        { label: 'Ingredients', align: 'right', render: r => r.recipe_id ? r.ingredient_count : '—' },
      ], data, { actions: [{ label: 'Open', onClick: r => openRecipe(r) }] }));
    } catch (e) { box.replaceChildren(errorBox(e, load)); }
  }

  async function openRecipe(row) {
    const canEdit = can(['Kitchen', 'Manager']);
    let existing = null;
    try { existing = (await api.get(`/kitchen/recipes/${row.menu_item_id}`)).data; } catch (e) { if (e.status !== 404) { toast(e.message, 'error'); return; } }
    const inv = canEdit ? (await api.get('/inventory/items', { active: 'true', limit: 100, sort: 'name' })).data : [];

    if (!canEdit) {
      modal({ title: row.menu_item, wide: true, actions: [{ label: 'Close', onClick: c => c() }],
        content: existing ? h('div', {}, h('p', {}, `Yield ${qty(existing.yield_portions)} portion(s) · cost per portion ${money(existing.cost_per_portion)} KWD`),
          dataTable([{ label: 'Ingredient', key: 'name' }, { label: 'Quantity', align: 'right', render: r => `${qty(r.quantity)} ${r.unit}` }], existing.ingredients))
          : h('p', { class: 'muted' }, 'No recipe yet.') });
      return;
    }
    const form = makeForm([
      { name: 'yield_portions', label: 'Recipe makes (portions)', type: 'number', step: 'any', min: 0, required: true, default: 1 },
      { name: 'notes', label: 'Notes', type: 'textarea', full: true }], existing || {}, 'create');
    const lines = lineItems({ options: inv.map(i => ({ value: i.id, label: `${i.name} (${i.unit})` })), qtyLabel: 'Quantity for the yield',
      initial: existing ? existing.ingredients.map(i => ({ value: i.inventory_item_id, qty: Number(i.quantity) })) : [] });
    modal({ title: `Recipe – ${row.menu_item}`, wide: true,
      content: h('form', { novalidate: true, onSubmit: e => e.preventDefault() }, form.el, h('h3', { style: 'margin:16px 0 8px' }, 'Ingredients'), lines.el,
        existing ? h('p', { class: 'muted' }, `Current cost per portion: ${money(existing.cost_per_portion)} KWD`) : null),
      actions: [{ label: 'Cancel', onClick: c => c() }, { label: 'Save recipe', class: 'btn-primary', onClick: async close => {
        if (!form.validate()) return;
        const ingredients = lines.getLines().map(l => ({ inventory_item_id: l.value, quantity: l.qty }));
        if (!ingredients.length) { toast('Add at least one ingredient', 'error'); return; }
        try { await api.put(`/kitchen/recipes/${row.menu_item_id}`, { ...form.values('create'), ingredients }); toast('Recipe saved', 'success'); close(); load(); }
        catch (e) { toast(e.message, 'error'); }
      } }] });
  }
  await load();
}
