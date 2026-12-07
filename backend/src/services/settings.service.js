// Allowed settings and their validation (pure).
const HttpError = require('../utils/httpError');

const RULES = {
  company_name: v => typeof v === 'string' && v.trim().length >= 1 && v.length <= 120,
  company_phone: v => typeof v === 'string' && v.length <= 30,
  company_address: v => typeof v === 'string' && v.length <= 300,
  currency: v => typeof v === 'string' && /^[A-Z]{3}$/.test(v),
  timezone: v => typeof v === 'string' && isValidTimezone(v),
  invoice_due_days: v => Number.isInteger(v) && v >= 0 && v <= 365,
  invoice_footer: v => typeof v === 'string' && v.length <= 300,
};

function isValidTimezone(tz) {
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
}

function validateSettings(obj) {
  const keys = Object.keys(obj);
  if (!keys.length) throw new HttpError(400, 'No settings provided');
  for (const k of keys) {
    if (!RULES[k]) throw new HttpError(400, `Unknown setting: ${k}`);
    if (!RULES[k](obj[k])) throw new HttpError(400, `Invalid value for ${k}`);
  }
  return obj;
}
module.exports = { validateSettings, RULES };
