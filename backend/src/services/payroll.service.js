// Pure payroll math (no DB). Works in fils (1/1000 KWD) to avoid float errors.
const WORKING_DAYS = 26;
const HOURS_PER_DAY = 8;
const OT_RATE = 1.25;

const toFils = n => Math.round(Number(n) * 1000);
const fromFils = f => Number((f / 1000).toFixed(3));

function calcPayslip({ basic, allowances = 0, absentDays = 0, overtimeHours = 0,
                       otherDeductions = 0, workingDays = WORKING_DAYS }) {
  const basicF = toFils(basic);
  const allowF = toFils(allowances);
  const dailyF = (basicF + allowF) / workingDays;
  const hourlyF = basicF / (workingDays * HOURS_PER_DAY);

  const absenceF = Math.round(dailyF * absentDays);
  const otF = Math.round(hourlyF * overtimeHours * OT_RATE);
  const dedF = toFils(otherDeductions);
  const netF = Math.max(0, basicF + allowF + otF - absenceF - dedF);

  return {
    basic: fromFils(basicF), allowances: fromFils(allowF),
    overtime_pay: fromFils(otF), absence_deduction: fromFils(absenceF),
    other_deductions: fromFils(dedF), net_pay: fromFils(netF),
  };
}

module.exports = { calcPayslip, WORKING_DAYS };
