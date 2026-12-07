// Pure invoice/payment rules, computed in fils.
const HttpError = require('../utils/httpError');
const toFils = n => Math.round(Number(n) * 1000);
const fromFils = f => Number((f / 1000).toFixed(3));

function calcInvoiceStatus(total, paid) {
  const t = toFils(total), p = toFils(paid);
  if (p >= t) return 'paid';
  return p > 0 ? 'partial' : 'unpaid';
}

// Returns the new paid amount, or throws if the payment is not allowed.
function applyPayment(total, alreadyPaid, amount) {
  const balance = toFils(total) - toFils(alreadyPaid);
  const a = toFils(amount);
  if (a <= 0) throw new HttpError(400, 'Payment amount must be positive');
  if (a > balance) throw new HttpError(400, `Payment exceeds the outstanding balance of ${fromFils(balance)}`);
  const newPaid = fromFils(toFils(alreadyPaid) + a);
  return { newPaid, balance: fromFils(balance - a), status: calcInvoiceStatus(total, newPaid) };
}

module.exports = { calcInvoiceStatus, applyPayment };
