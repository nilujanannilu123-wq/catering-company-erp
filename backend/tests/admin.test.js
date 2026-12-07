const test = require('node:test');
const assert = require('node:assert');
const { agingBuckets, calcProfitLoss } = require('../src/services/report.service');
const { validateSettings } = require('../src/services/settings.service');

test('receivables aging buckets', () => {
  const r = agingBuckets([
    { due_date: '2026-12-20', balance: 100 },     // not yet due
    { due_date: '2026-12-06', balance: 50.5 },    // due today -> current
    { due_date: '2026-11-26', balance: 10 },      // 10 days late
    { due_date: '2026-10-20', balance: 20.25 },   // 47 days late
    { due_date: '2026-09-20', balance: 5 },       // 77 days late
    { due_date: '2026-06-01', balance: 1.125 },   // 188 days late
  ], '2026-12-06');
  assert.deepStrictEqual(r, { current: 150.5, d1_30: 10, d31_60: 20.25, d61_90: 5, d90_plus: 1.125, total: 186.875 });
});

test('profit and loss', () => {
  const r = calcProfitLoss({ revenue: 1000, purchases: 300.5, payroll: 250, expenses: 99.5 });
  assert.deepStrictEqual(r, { total_costs: 650, net_profit: 350, margin_percent: 35 });
  assert.strictEqual(calcProfitLoss({ revenue: 0, purchases: 10, payroll: 0, expenses: 0 }).net_profit, -10);
  assert.strictEqual(calcProfitLoss({ revenue: 0, purchases: 0, payroll: 0, expenses: 0 }).margin_percent, 0);
});

test('settings validation', () => {
  assert.doesNotThrow(() => validateSettings({ currency: 'KWD', invoice_due_days: 30, timezone: 'Asia/Kuwait' }));
  assert.throws(() => validateSettings({ currency: 'kwd' }), /Invalid value/);
  assert.throws(() => validateSettings({ invoice_due_days: -1 }), /Invalid value/);
  assert.throws(() => validateSettings({ invoice_due_days: '15' }), /Invalid value/);
  assert.throws(() => validateSettings({ timezone: 'Mars/Base' }), /Invalid value/);
  assert.throws(() => validateSettings({ jwt_secret: 'x' }), /Unknown setting/);
  assert.throws(() => validateSettings({}), /No settings/);
});
