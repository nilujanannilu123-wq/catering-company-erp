// Pure stock / purchase maths (no DB).
const HttpError = require('../utils/httpError');
const toFils = n => Math.round(Number(n) * 1000);
const fromFils = f => Number((f / 1000).toFixed(3));

// Weighted-average cost after receiving stock.
function calcAvgCost(oldQty, oldCost, inQty, inCost) {
  const totalQty = Number(oldQty) + Number(inQty);
  if (totalQty <= 0) return Number(oldCost);
  const value = Number(oldQty) * toFils(oldCost) + Number(inQty) * toFils(inCost);
  return fromFils(Math.round(value / totalQty));
}

function calcPoTotal(lines) {
  return fromFils(lines.reduce((s, l) => s + Math.round(Number(l.quantity) * toFils(l.unit_cost)), 0));
}

// Quantities are compared in thousandths to avoid float noise.
const q3 = n => Math.round(Number(n) * 1000);

function checkReceiptQty(ordered, alreadyReceived, receiving) {
  const remaining = q3(ordered) - q3(alreadyReceived);
  if (q3(receiving) > remaining)
    throw new HttpError(400, `Cannot receive ${receiving}; only ${remaining / 1000} still outstanding`);
}

module.exports = { calcAvgCost, calcPoTotal, checkReceiptQty, q3 };
