/**
 * Date helpers. The assistant works in business-day terms ("aaj", "kal",
 * "is hafte") so everything is reduced to local YYYY-MM-DD boundaries.
 */
export function todayISO(d = new Date()) {
  const tz = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return tz.toISOString().slice(0, 10);
}

export function shiftDays(iso, days) {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return todayISO(d);
}

/**
 * Turn a coarse period token into an inclusive [from, to] ISO range.
 * Supported: today | yesterday | week | month | all
 */
export function periodRange(period = 'today', now = new Date()) {
  const today = todayISO(now);
  switch (period) {
    case 'yesterday': {
      const y = shiftDays(today, -1);
      return { from: y, to: y, period };
    }
    case 'week':
      return { from: shiftDays(today, -6), to: today, period };
    case 'month':
      return { from: shiftDays(today, -29), to: today, period };
    case 'all':
      return { from: '0000-01-01', to: '9999-12-31', period };
    case 'today':
    default:
      return { from: today, to: today, period: 'today' };
  }
}

/** Inclusive date-range test on an ISO timestamp. */
export function inRange(isoTimestamp, from, to) {
  const day = String(isoTimestamp).slice(0, 10);
  return day >= from && day <= to;
}

export default { todayISO, shiftDays, periodRange, inRange };
