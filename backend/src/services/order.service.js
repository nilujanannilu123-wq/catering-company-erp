// Pure order logic (no DB): totals in fils and the status workflow.
const HttpError = require('../utils/httpError');

const toFils = n => Math.round(Number(n) * 1000);
const fromFils = f => Number((f / 1000).toFixed(3));

function calcOrderTotals(lines, discount = 0) {
  const lineF = lines.map(l => Math.round(Number(l.quantity) * toFils(l.unit_price)));
  const subtotalF = lineF.reduce((a, b) => a + b, 0);
  const discountF = toFils(discount);
  if (discountF > subtotalF) throw new HttpError(400, 'Discount cannot exceed the order subtotal');
  return {
    line_totals: lineF.map(fromFils),
    subtotal: fromFils(subtotalF),
    discount: fromFils(discountF),
    total: fromFils(subtotalF - discountF),
  };
}

const TRANSITIONS = {
  draft: ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['delivered', 'cancelled'],
  delivered: [],
  cancelled: [],
};
const canTransition = (from, to) => (TRANSITIONS[from] || []).includes(to);

// Who may move an order INTO each status (Admin always allowed by authorize logic).
const STATUS_ROLES = {
  confirmed: ['Sales', 'Manager'],
  preparing: ['Kitchen', 'Manager'],
  ready: ['Kitchen', 'Manager'],
  delivered: ['Sales', 'Manager'],
  cancelled: ['Sales', 'Manager'],
};

module.exports = { calcOrderTotals, canTransition, TRANSITIONS, STATUS_ROLES };
