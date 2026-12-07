export const EMPLOYEE_STATUSES = [
  "Onboarding",
  "Probation",
  "Active",
  "Exited",
] as const;

export type CanonicalEmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

export const EMPLOYEE_ALLOWED_NEXT_STATES: Record<
  CanonicalEmployeeStatus,
  readonly CanonicalEmployeeStatus[]
> = {
  Onboarding: ["Onboarding", "Probation", "Active", "Exited"],
  Probation: ["Probation", "Active", "Exited"],
  Active: ["Active", "Probation", "Exited"],
  Exited: ["Exited"],
};

export const FRICTION_STATUSES = [
  "Open",
  "Investigating",
  "Actioned",
  "Resolved",
  "Dismissed",
] as const;

export type CanonicalFrictionStatus = (typeof FRICTION_STATUSES)[number];

export const FRICTION_ALLOWED_NEXT_STATES: Record<
  CanonicalFrictionStatus,
  readonly CanonicalFrictionStatus[]
> = {
  Open: ["Open", "Investigating", "Actioned", "Dismissed"],
  Investigating: ["Investigating", "Actioned", "Resolved", "Dismissed"],
  Actioned: ["Actioned", "Resolved", "Investigating"],
  Resolved: ["Resolved"],
  Dismissed: ["Dismissed"],
};
