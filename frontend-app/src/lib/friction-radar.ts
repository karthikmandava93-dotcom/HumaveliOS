import type {
  Candidate,
  Employee,
  FindingSeverity,
  FindingStatus,
  FrictionFinding,
  PerformanceGoal,
} from "@/types/domain";

export interface FindingOverride {
  status?: FindingStatus;
  ownerEmail?: string | null;
  dueDate?: string | null;
}

const OVERRIDES_KEY = "humavelios_friction_overrides_v1";

export function loadFindingOverrides(): Record<string, FindingOverride> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(OVERRIDES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, FindingOverride>) : {};
  } catch {
    return {};
  }
}

export function saveFindingOverride(
  findingId: string,
  patch: FindingOverride
): Record<string, FindingOverride> {
  const current = loadFindingOverrides();
  const next = {
    ...current,
    [findingId]: { ...current[findingId], ...patch },
  };
  if (typeof window !== "undefined") {
    localStorage.setItem(OVERRIDES_KEY, JSON.stringify(next));
  }
  return next;
}

export function computeFrictionFindings(
  employees: Employee[],
  candidates: Candidate[],
  goals: PerformanceGoal[]
): FrictionFinding[] {
  const findings: FrictionFinding[] = [];
  const overrides = loadFindingOverrides();
  const todayIso = new Date().toISOString().slice(0, 10);
  const nowMs = Date.now();

  const applyOverride = (
    base: Omit<FrictionFinding, "status" | "ownerEmail" | "dueDate"> & {
      status?: FindingStatus;
      ownerEmail?: string | null;
      dueDate?: string | null;
    }
  ): FrictionFinding => {
    const ov = overrides[base.id];
    return {
      ...base,
      status: ov?.status ?? base.status ?? "Open",
      ownerEmail: ov?.ownerEmail !== undefined ? ov.ownerEmail : base.ownerEmail ?? null,
      dueDate: ov?.dueDate !== undefined ? ov.dueDate : base.dueDate ?? null,
    };
  };

  // Rule 1: Overdue goals
  const overdueGoals = goals.filter(
    (g) => g.status !== "Completed" && g.dueDate < todayIso
  );
  if (overdueGoals.length > 0) {
    const severity: FindingSeverity = overdueGoals.length >= 2 ? "High" : "Medium";
    findings.push(
      applyOverride({
        id: "rule-overdue-goals",
        ruleId: "PERF-01",
        title: `${overdueGoals.length} performance goal(s) past due date`,
        category: "Performance",
        severity,
        evidence: `Overdue owners: ${overdueGoals
          .map((g) => `${g.employeeName} ("${g.title}", due ${g.dueDate})`)
          .join("; ")}.`,
        recommendedAction:
          "Run a 15-minute check-in with each owner to either close out deliverables or adjust target dates in Performance & Goals.",
        createdAt: todayIso,
        updatedAt: todayIso,
      })
    );
  }

  // Rule 2: Active employees currently onboarding
  const onboardingEmps = employees.filter((e) => e.status === "Onboarding");
  if (onboardingEmps.length > 0) {
    findings.push(
      applyOverride({
        id: "rule-active-onboarding",
        ruleId: "ONB-01",
        title: `${onboardingEmps.length} new hire(s) in active onboarding`,
        category: "Onboarding",
        severity: "Low",
        evidence: `Onboarding cohort: ${onboardingEmps
          .map((e) => `${e.fullName} (${e.department}, ${e.location})`)
          .join(", ")}.`,
        recommendedAction:
          "Verify day-1 access, buddy assignment, and 30-60-90 day milestones in AI Onboarding.",
        createdAt: todayIso,
        updatedAt: todayIso,
      })
    );
  }

  // Rule 3: Stalled candidates in Screening/Interview (> 21 days since applied)
  const stalledCandidates = candidates.filter((c) => {
    if (!["Screening", "Interview"].includes(c.stage)) return false;
    const appliedMs = new Date(c.appliedAt).getTime();
    if (Number.isNaN(appliedMs)) return false;
    const days = (nowMs - appliedMs) / (1000 * 60 * 60 * 24);
    return days > 21;
  });
  if (stalledCandidates.length > 0) {
    findings.push(
      applyOverride({
        id: "rule-stalled-candidates",
        ruleId: "REC-01",
        title: `${stalledCandidates.length} candidate(s) aging in Screening/Interview`,
        category: "Recruitment",
        severity: stalledCandidates.length >= 4 ? "High" : "Medium",
        evidence: `${stalledCandidates.length} active applicant(s) have been in Screening or Interview for over 21 days (e.g., ${stalledCandidates
          .slice(0, 3)
          .map((c) => `${c.fullName} — ${c.roleTitle}`)
          .join(", ")}).`,
        recommendedAction:
          "Prompt hiring managers for rubric feedback within 48 hours or move stagnant profiles to Rejected/Withdrawn.",
        createdAt: todayIso,
        updatedAt: todayIso,
      })
    );
  }

  // Rule 4: Active employees missing reporting manager or skills
  const missingMeta = employees.filter(
    (e) =>
      e.status === "Active" &&
      (!e.managerId && !e.designation.startsWith("VP") && !e.designation.startsWith("Head"))
  );
  if (missingMeta.length > 0) {
    findings.push(
      applyOverride({
        id: "rule-missing-manager",
        ruleId: "DATA-01",
        title: `${missingMeta.length} active employee(s) missing reporting manager`,
        category: "Data Quality",
        severity: "Medium",
        evidence: `Unlinked profiles: ${missingMeta
          .map((e) => `${e.fullName} (${e.employeeCode})`)
          .join(", ")}.`,
        recommendedAction:
          "Assign a reporting manager in Employees 360 so org chart hierarchy and 1:1 routing stay accurate.",
        createdAt: todayIso,
        updatedAt: todayIso,
      })
    );
  }

  return findings;
}
