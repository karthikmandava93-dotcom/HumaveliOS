const ALL = Object.freeze(['admin', 'hr', 'manager', 'employee']);
export const WORKSPACE_ACCESS = Object.freeze({
  '/app': ALL,
  '/app/impact': Object.freeze(['admin', 'hr', 'manager']),
  '/app/action-centre': Object.freeze(['admin', 'hr', 'manager']),
  '/app/friction-radar': Object.freeze(['admin', 'hr', 'manager']),
  '/app/employees': Object.freeze(['hr', 'manager']),
  '/app/onboarding': ALL,
  '/app/recruitment': Object.freeze(['hr']),
  '/app/goals': ALL,
  '/app/hr-operations': ALL,
  '/app/payroll': ALL,
  '/app/attendance-leave': ALL,
  '/app/compliance': ALL,
  '/app/pulse': ALL,
  '/app/analytics': Object.freeze(['admin', 'hr', 'manager']),
  '/app/admin': Object.freeze(['admin']),
});
export function canAccessWorkspace(role, pathname) {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return Object.hasOwn(WORKSPACE_ACCESS, normalized) && WORKSPACE_ACCESS[normalized].includes(role);
}
