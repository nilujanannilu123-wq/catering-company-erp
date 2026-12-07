const db = require('../config/db');
const HttpError = require('../utils/httpError');
const audit = require('../utils/audit');
const { calcRequirements } = require('../services/kitchen.service');

/* ---------- Recipes ---------- */
exports.listRecipes = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT m.id AS menu_item_id, m.name AS menu_item, r.id AS recipe_id, r.yield_portions,
              (SELECT COUNT(*)::int FROM recipe_items ri WHERE ri.recipe_id = r.id) AS ingredient_count
       FROM menu_items m LEFT JOIN recipes r ON r.menu_item_id = m.id
       WHERE m.is_available ORDER BY m.name`);
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
};

exports.getRecipe = async (req, res, next) => {
  try {
    const r = (await db.query(
      `SELECT r.*, m.name AS menu_item FROM recipes r JOIN menu_items m ON m.id = r.menu_item_id
       WHERE r.menu_item_id=$1`, [req.params.menuItemId])).rows[0];
    if (!r) throw new HttpError(404, 'No recipe for this menu item');
    const ingredients = (await db.query(
      `SELECT ri.inventory_item_id, ri.quantity, i.name, i.unit, i.avg_cost
       FROM recipe_items ri JOIN inventory_items i ON i.id = ri.inventory_item_id
       WHERE ri.recipe_id=$1 ORDER BY i.name`, [r.id])).rows;
    const cost = ingredients.reduce((s, i) => s + Number(i.quantity) * Number(i.avg_cost), 0) / Number(r.yield_portions);
    res.json({ success: true, data: { ...r, ingredients, cost_per_portion: Number(cost.toFixed(3)) } });
  } catch (e) { next(e); }
};

// Create or replace the recipe of a menu item.
exports.saveRecipe = async (req, res, next) => {
  try {
    const menuItemId = Number(req.params.menuItemId);
    const b = req.body;
    const recipe = await db.withTransaction(async c => {
      const m = await c.query('SELECT 1 FROM menu_items WHERE id=$1', [menuItemId]);
      if (!m.rows[0]) throw new HttpError(404, 'Menu item not found');
      const ids = b.ingredients.map(i => i.inventory_item_id);
      const ex = await c.query('SELECT COUNT(*)::int n FROM inventory_items WHERE id = ANY($1)', [ids]);
      if (ex.rows[0].n !== ids.length) throw new HttpError(400, 'One or more ingredients not found in inventory');

      const r = (await c.query(
        `INSERT INTO recipes (menu_item_id, yield_portions, notes) VALUES ($1,$2,$3)
         ON CONFLICT (menu_item_id) DO UPDATE SET yield_portions=EXCLUDED.yield_portions,
           notes=EXCLUDED.notes, updated_at=now() RETURNING *`,
        [menuItemId, b.yield_portions, b.notes || null])).rows[0];
      await c.query('DELETE FROM recipe_items WHERE recipe_id=$1', [r.id]);
      for (const i of b.ingredients)
        await c.query('INSERT INTO recipe_items (recipe_id, inventory_item_id, quantity) VALUES ($1,$2,$3)',
          [r.id, i.inventory_item_id, i.quantity]);
      return r;
    });
    await audit(req, 'SAVE_RECIPE', 'recipe', recipe.id, { menu_item_id: menuItemId });
    res.json({ success: true, data: recipe });
  } catch (e) { next(e); }
};

/* ---------- Production ---------- */
async function loadRequirements(c, orderId) {
  const lines = (await c.query('SELECT menu_item_id, item_name, quantity FROM order_items WHERE order_id=$1', [orderId])).rows;
  const ids = lines.map(l => l.menu_item_id);
  const rows = (await c.query(
    `SELECT r.menu_item_id, r.yield_portions, ri.inventory_item_id, ri.quantity
     FROM recipes r JOIN recipe_items ri ON ri.recipe_id = r.id WHERE r.menu_item_id = ANY($1)`, [ids])).rows;
  const recipes = {};
  for (const x of rows) {
    recipes[x.menu_item_id] ||= { yield_portions: x.yield_portions, ingredients: [] };
    recipes[x.menu_item_id].ingredients.push({ inventory_item_id: x.inventory_item_id, quantity: x.quantity });
  }
  const calc = calcRequirements(lines, recipes);
  const noRecipe = lines.filter(l => calc.noRecipe.includes(l.menu_item_id)).map(l => l.item_name);
  return { needs: calc.needs, noRecipe };
}

// Preview: what does this order need and do we have it?
exports.requirements = async (req, res, next) => {
  try {
    const o = (await db.query('SELECT id, order_no, status FROM orders WHERE id=$1', [req.params.id])).rows[0];
    if (!o) throw new HttpError(404, 'Order not found');
    const { needs, noRecipe } = await loadRequirements(db, o.id);
    const ids = Object.keys(needs).map(Number);
    const stock = (await db.query(
      'SELECT id, name, unit, quantity_on_hand FROM inventory_items WHERE id = ANY($1) ORDER BY name', [ids])).rows;
    const items = stock.map(s => ({
      inventory_item_id: s.id, name: s.name, unit: s.unit,
      required: needs[s.id], on_hand: Number(s.quantity_on_hand),
      shortage: Math.max(0, Number((needs[s.id] - Number(s.quantity_on_hand)).toFixed(3))),
    }));
    res.json({ success: true, data: { order_no: o.order_no, status: o.status, items,
      can_start: items.every(i => i.shortage === 0), items_without_recipe: noRecipe } });
  } catch (e) { next(e); }
};

// Confirmed -> Preparing: issues ingredients from stock, all or nothing.
exports.startPreparation = async (req, res, next) => {
  try {
    const orderId = Number(req.params.id);
    const result = await db.withTransaction(async c => {
      const o = (await c.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE', [orderId])).rows[0];
      if (!o) throw new HttpError(404, 'Order not found');
      if (o.status !== 'confirmed') throw new HttpError(400, `Order must be "confirmed" to start preparation (now "${o.status}")`);

      const { needs, noRecipe } = await loadRequirements(c, orderId);
      const issued = [];
      for (const invId of Object.keys(needs).map(Number).sort((a, b) => a - b)) {   // fixed order avoids deadlocks
        const need = needs[invId];
        const { rows } = await c.query(
          `UPDATE inventory_items SET quantity_on_hand = quantity_on_hand - $1
           WHERE id=$2 AND quantity_on_hand >= $1 RETURNING id, name, unit, avg_cost, quantity_on_hand`, [need, invId]);
        if (!rows[0]) {
          const it = (await c.query('SELECT name, unit, quantity_on_hand FROM inventory_items WHERE id=$1', [invId])).rows[0];
          throw new HttpError(400, `Insufficient stock for ${it.name}: need ${need} ${it.unit}, have ${it.quantity_on_hand}`);
        }
        await c.query(
          `INSERT INTO stock_movements (item_id, type, quantity, unit_cost, ref_type, ref_id, notes, created_by)
           VALUES ($1,'usage',$2,$3,'order',$4,$5,$6)`,
          [invId, -need, rows[0].avg_cost, orderId, `Order ${o.order_no}`, req.user.id]);
        issued.push({ item: rows[0].name, unit: rows[0].unit, quantity: need });
      }
      await c.query(`UPDATE orders SET status='preparing', updated_at=now() WHERE id=$1`, [orderId]);
      return { order_no: o.order_no, issued, items_without_recipe: noRecipe };
    });
    await audit(req, 'START_PREPARATION', 'order', orderId, { issued: result.issued.length });
    res.json({ success: true, data: result });
  } catch (e) { next(e); }
};

// Simple production board: orders still to be cooked / handed over.
exports.board = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT o.id, o.order_no, o.status, o.event_date, o.event_time, o.guests, o.venue,
              c.name AS customer_name,
              COALESCE(json_agg(json_build_object('item', oi.item_name, 'quantity', oi.quantity) ORDER BY oi.id), '[]') AS items
       FROM orders o JOIN customers c ON c.id = o.customer_id
       JOIN order_items oi ON oi.order_id = o.id
       WHERE o.status IN ('confirmed','preparing','ready')
       GROUP BY o.id, c.name ORDER BY o.event_date, o.event_time NULLS LAST`);
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
};
