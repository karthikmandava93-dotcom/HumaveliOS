export const PLANNING_HORIZONS = Object.freeze([3, 6, 12]);
export const MAX_MONTHLY_CHANGE = 1000000;

function parseCount(value, maximum) {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed <= maximum ? parsed : null;
}

// Uses only the active headcount provided by the role-scoped summary.
// No estimates from rounded percentages or total employee records.
export function activePlanningBaseline(analytics, role) {
  if (!['admin', 'hr', 'manager'].includes(role)) return null;
  const hasVerified = analytics && Object.hasOwn(analytics, 'planning_active_headcount');
  const active = hasVerified ? analytics.planning_active_headcount : analytics?.active_employees;
  const total = analytics?.total_employees;
  return Number.isSafeInteger(active) && active >= 0 &&
    Number.isSafeInteger(total) && total >= active && (!hasVerified || (Number.isSafeInteger(analytics.active_employees) && analytics.active_employees >= active && analytics.active_employees <= total)) ? active : null;
}

export function projectHeadcount({ baseline, months, hires, exits, target = '' }) {
  const fail = error => ({error, rows: []});
  if (!Number.isSafeInteger(baseline) || baseline < 0) return fail('Active headcount is unavailable.');
  if (!PLANNING_HORIZONS.includes(months)) return fail('Choose a 3, 6 or 12 month horizon.');
  const monthlyHires = parseCount(hires, MAX_MONTHLY_CHANGE);
  const monthlyExits = parseCount(exits, MAX_MONTHLY_CHANGE);
  if (monthlyHires === null || monthlyExits === null) return fail('Enter whole monthly counts from 0 to 1,000,000.');
  const desired = target === '' ? null : parseCount(target, Number.MAX_SAFE_INTEGER);
  if (target !== '' && desired === null) return fail('Enter a non-negative whole-number target or leave it blank.');
  const rows = [];
  let opening = baseline;
  for (let month = 1; month <= months; month += 1) {
    const available = opening + monthlyHires;
    if (!Number.isSafeInteger(available)) return fail('The scenario exceeds the supported headcount range.');
    if (monthlyExits > available) return fail('Month ' + month + ': planned exits exceed the available headcount.');
    const closing = available - monthlyExits;
    rows.push({ month, opening, hires: monthlyHires, exits: monthlyExits, closing });
    opening = closing;
  }
  return {
    error: '', rows, ending: opening, netChange: opening - baseline,
    totalHires: monthlyHires * months, totalExits: monthlyExits * months,
    target: desired, targetDifference: desired === null ? null : opening - desired,
  };
}
