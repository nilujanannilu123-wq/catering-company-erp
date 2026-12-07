const test = require('node:test');
const assert = require('node:assert');
const { calcAvgCost, calcPoTotal, checkReceiptQty } = require('../src/services/stock.service');

test('weighted average cost', () => {
  // 10 kg @ 1.000 on hand, receive 30 kg @ 2.000 -> (10 + 60) / 40 = 1.750
  assert.strictEqual(calcAvgCost(10, 1, 30, 2), 1.75);
  assert.strictEqual(calcAvgCost(0, 0, 5, 3.5), 3.5);
  assert.strictEqual(calcAvgCost(3, 1, 0, 9), 1);
});

test('PO total', () => {
  assert.strictEqual(calcPoTotal([{ quantity: 12.5, unit_cost: 1.2 }, { quantity: 3, unit_cost: 0.333 }]), 15.999);
});

test('receipt cannot exceed outstanding quantity', () => {
  checkReceiptQty(100, 40, 60);                                   // exactly the remainder: ok
  assert.throws(() => checkReceiptQty(100, 40, 60.001), /outstanding/);
  assert.throws(() => checkReceiptQty(10, 10, 1), /outstanding/);
});
