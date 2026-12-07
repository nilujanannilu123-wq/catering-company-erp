// Pure report maths (fils based).
const toFils = n => Math.round(Number(n) * 1000);
const fromFils = f => Number((f / 1000).toFixed(3));

const dayNumber = s => { const [y, m, d] = s.split('-').map(Number); return Math.floor(Date.UTC(y, m - 1, d) / 86400000); };

// items: [{ due_date: 'YYYY-MM-DD', balance }], today: 'YYYY-MM-DD'
function agingBuckets(items, today) {
  const b = { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0 };
  for (const it of items) {
    const late = dayNumber(today) - dayNumber(it.due_date);
    const f = toFils(it.balance);
    if (late <= 0) b.current += f;
    else if (late <= 30) b.d1_30 += f;
    else if (late <= 60) b.d31_60 += f;
    else if (late <= 90) b.d61_90 += f;
    else b.d90_plus += f;
  }
  const total = Object.values(b).reduce((a, c) => a + c, 0);
  return { current: fromFils(b.current), d1_30: fromFils(b.d1_30), d31_60: fromFils(b.d31_60),
           d61_90: fromFils(b.d61_90), d90_plus: fromFils(b.d90_plus), total: fromFils(total) };
}

function calcProfitLoss({ revenue, purchases, payroll, expenses }) {
  const costs = toFils(purchases) + toFils(payroll) + toFils(expenses);
  const net = toFils(revenue) - costs;
  return { total_costs: fromFils(costs), net_profit: fromFils(net),
           margin_percent: toFils(revenue) > 0 ? Number(((net / toFils(revenue)) * 100).toFixed(1)) : 0 };
}
module.exports = { agingBuckets, calcProfitLoss };
