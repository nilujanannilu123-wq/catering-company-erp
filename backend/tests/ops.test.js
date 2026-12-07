const test = require('node:test');
const assert = require('node:assert');
const { calcRequirements } = require('../src/services/kitchen.service');
const { calcInvoiceStatus, applyPayment } = require('../src/services/billing.service');

test('ingredient requirements scale by quantity and yield', () => {
  // Recipe: 10 portions need 5 kg rice + 2 kg chicken. Order: 25 portions of item 1, 10 of item 1 again, 4 of item 2 (rice only, yield 1)
  const recipes = {
    1: { yield_portions: 10, ingredients: [{ inventory_item_id: 100, quantity: 5 }, { inventory_item_id: 200, quantity: 2 }] },
    2: { yield_portions: 1, ingredients: [{ inventory_item_id: 100, quantity: 0.25 }] },
  };
  const r = calcRequirements([
    { menu_item_id: 1, quantity: 25 }, { menu_item_id: 1, quantity: 10 },
    { menu_item_id: 2, quantity: 4 }, { menu_item_id: 3, quantity: 9 },
  ], recipes);
  assert.deepStrictEqual(r.needs, { 100: 18.5, 200: 7 });   // rice: 12.5+5+1, chicken: 5+2
  assert.deepStrictEqual(r.noRecipe, [3]);
});

test('invoice status from payments', () => {
  assert.strictEqual(calcInvoiceStatus(100, 0), 'unpaid');
  assert.strictEqual(calcInvoiceStatus(100, 40.5), 'partial');
  assert.strictEqual(calcInvoiceStatus(100, 100), 'paid');
});

test('payments: partial then full, never overpay', () => {
  const a = applyPayment(150.5, 0, 50.25);
  assert.deepStrictEqual(a, { newPaid: 50.25, balance: 100.25, status: 'partial' });
  const b = applyPayment(150.5, 50.25, 100.25);
  assert.deepStrictEqual(b, { newPaid: 150.5, balance: 0, status: 'paid' });
  assert.throws(() => applyPayment(150.5, 50.25, 100.251), /exceeds/);
  assert.throws(() => applyPayment(10, 0, 0), /positive/);
});
