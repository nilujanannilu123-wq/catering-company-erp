// Pure: how much of each ingredient does an order need?
// recipes: { [menu_item_id]: { yield_portions, ingredients: [{ inventory_item_id, quantity }] } }
function calcRequirements(lines, recipes) {
  const needs = new Map();      // inventory_item_id -> quantity (3 decimals)
  const noRecipe = [];
  for (const line of lines) {
    const r = recipes[line.menu_item_id];
    if (!r) { if (!noRecipe.includes(line.menu_item_id)) noRecipe.push(line.menu_item_id); continue; }
    for (const ing of r.ingredients) {
      const qty = Math.round((Number(ing.quantity) * Number(line.quantity) / Number(r.yield_portions)) * 1000);
      needs.set(ing.inventory_item_id, (needs.get(ing.inventory_item_id) || 0) + qty);
    }
  }
  const out = {};
  for (const [id, q] of needs) if (q > 0) out[id] = q / 1000;
  return { needs: out, noRecipe };
}
module.exports = { calcRequirements };
