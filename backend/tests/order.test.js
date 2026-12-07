const test = require('node:test');
const assert = require('node:assert');
const { calcOrderTotals, canTransition } = require('../src/services/order.service');

test('totals with discount', () => {
  const t = calcOrderTotals([
    { quantity: 50, unit_price: 2.5 },      // 125.000
    { quantity: 10, unit_price: 3.333 },    // 33.330
  ], 8.33);
  assert.deepStrictEqual(t.line_totals, [125, 33.33]);
  assert.strictEqual(t.subtotal, 158.33);
  assert.strictEqual(t.total, 150);
});

test('discount larger than subtotal is rejected', () => {
  assert.throws(() => calcOrderTotals([{ quantity: 1, unit_price: 5 }], 6), /Discount/);
});

test('fractional quantity rounds to fils', () => {
  assert.strictEqual(calcOrderTotals([{ quantity: 2.5, unit_price: 1.001 }]).total, 2.503);
});

test('status workflow', () => {
  assert.ok(canTransition('draft', 'confirmed'));
  assert.ok(canTransition('ready', 'cancelled'));
  assert.ok(!canTransition('draft', 'delivered'));
  assert.ok(!canTransition('delivered', 'cancelled'));
  assert.ok(!canTransition('cancelled', 'confirmed'));
});
