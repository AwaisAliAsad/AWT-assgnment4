import config from '../config.js';

/** Round to 2dp but drop a trailing ".00" so spoken replies stay natural. */
export function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function formatAmount(n) {
  const v = round2(n ?? 0);
  const fixed = Number.isInteger(v) ? String(v) : v.toFixed(2);
  return fixed.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** "PKR 1,800" - used in every confirmation message. */
export function formatMoney(n, currency = config.currency) {
  return `${currency} ${formatAmount(n)}`;
}

/** Quantity + unit, e.g. "10 kg". */
export function formatQty(qty, unit) {
  const v = round2(qty ?? 0);
  const num = Number.isInteger(v) ? String(v) : String(v);
  return unit ? `${num} ${unit}` : num;
}

export default { round2, formatAmount, formatMoney, formatQty };
