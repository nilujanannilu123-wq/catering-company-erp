const test = require('node:test');
const assert = require('node:assert');
const { calcPayslip } = require('../src/services/payroll.service');

test('full month, no absence', () => {
  const p = calcPayslip({ basic: 300, allowances: 100 });
  assert.strictEqual(p.net_pay, 400);
  assert.strictEqual(p.absence_deduction, 0);
});

test('absence and overtime', () => {
  const p = calcPayslip({ basic: 300, allowances: 100, absentDays: 2, overtimeHours: 4 });
  assert.strictEqual(p.absence_deduction, 30.769);
  assert.strictEqual(p.overtime_pay, 7.212);
  assert.strictEqual(p.net_pay, 376.443);
});

test('manual deduction reduces net, never below zero', () => {
  assert.strictEqual(calcPayslip({ basic: 300, allowances: 100, otherDeductions: 50 }).net_pay, 350);
  assert.strictEqual(calcPayslip({ basic: 100, otherDeductions: 500 }).net_pay, 0);
});
