import type { Candidate, Employee, PerformanceGoal } from "@/types/domain";

export interface WorkforceSummary {
  totalEmployees: number;
  activeCount: number;
  onboardingCount: number;
  onLeaveCount: number;
  offboardingCount: number;
  exitedCount: number;
  retentionRate: number | null;
  avgPerformanceScore: number | null;
  ratedCount: number;
  openPipelineCount: number;
  overdueGoalsCount: number;
}

export interface CategoryMetric {
  name: string;
  count: number;
  active: number;
  avgScore: number | null;
}

export interface MonthlyFlowPoint {
  month: string;
  hires: number;
  exits: number;
  net: number;
}

export interface TenureBucket {
  bucket: string;
  count: number;
}

export interface MilestoneItem {
  id: string;
  type: "onboarding" | "overdue-goal" | "offboarding";
  title: string;
  subtitle: string;
  dateLabel: string;
  href: string;
  tone: "info" | "warning" | "danger";
}

export function computeWorkforceSummary(
  employees: Employee[],
  candidates: Candidate[],
  goals: PerformanceGoal[]
): WorkforceSummary {
  const activeCount = employees.filter((e) => e.status === "Active").length;
  const onboardingCount = employees.filter((e) => e.status === "Onboarding").length;
  const onLeaveCount = employees.filter((e) => e.status === "On Leave").length;
  const offboardingCount = employees.filter((e) => e.status === "Offboarding").length;
  const exitedCount = employees.filter((e) => e.status === "Exited").length;

  const total = employees.length;
  const retentionRate =
    total >= 5 ? Math.round(((total - exitedCount) / total) * 1000) / 10 : null;

  const rated = employees.filter(
    (e) => e.performanceScore !== null && e.status !== "Exited"
  );
  const avgPerformanceScore =
    rated.length > 0
      ? Math.round(
          (rated.reduce((sum, e) => sum + (e.performanceScore ?? 0), 0) /
            rated.length) *
            10
        ) / 10
      : null;

  const openPipelineCount = candidates.filter(
    (c) => !["Hired", "Rejected", "Withdrawn"].includes(c.stage)
  ).length;

  const todayIso = new Date().toISOString().slice(0, 10);
  const overdueGoalsCount = goals.filter(
    (g) => g.status !== "Completed" && g.dueDate < todayIso
  ).length;

  return {
    totalEmployees: total,
    activeCount,
    onboardingCount,
    onLeaveCount,
    offboardingCount,
    exitedCount,
    retentionRate,
    avgPerformanceScore,
    ratedCount: rated.length,
    openPipelineCount,
    overdueGoalsCount,
  };
}

export function computeDepartmentBreakdown(
  employees: Employee[]
): CategoryMetric[] {
  const map = new Map<string, Employee[]>();
  employees.forEach((emp) => {
    const list = map.get(emp.department) ?? [];
    list.push(emp);
    map.set(emp.department, list);
  });

  return Array.from(map.entries())
    .map(([name, list]) => {
      const active = list.filter((e) => e.status !== "Exited").length;
      const rated = list.filter(
        (e) => e.performanceScore !== null && e.status !== "Exited"
      );
      const avgScore =
        rated.length > 0
          ? Math.round(
              (rated.reduce((s, e) => s + (e.performanceScore ?? 0), 0) /
                rated.length) *
                10
            ) / 10
          : null;
      return { name, count: list.length, active, avgScore };
    })
    .sort((a, b) => b.active - a.active);
}

export function computeLocationBreakdown(
  employees: Employee[]
): Array<{ name: string; value: number }> {
  const counts = new Map<string, number>();
  employees
    .filter((e) => e.status !== "Exited")
    .forEach((e) => {
      counts.set(e.location, (counts.get(e.location) ?? 0) + 1);
    });
  return Array.from(counts.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
}

export function computeEmploymentTypeBreakdown(
  employees: Employee[]
): Array<{ name: string; value: number }> {
  const counts = new Map<string, number>();
  employees
    .filter((e) => e.status !== "Exited")
    .forEach((e) => {
      counts.set(e.employmentType, (counts.get(e.employmentType) ?? 0) + 1);
    });
  return Array.from(counts.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
}

export function computeTenureDistribution(
  employees: Employee[]
): TenureBucket[] {
  const now = Date.now();
  const buckets: Record<string, number> = {
    "< 6m": 0,
    "6m – 1y": 0,
    "1y – 2y": 0,
    "2y – 3y": 0,
    "3y+": 0,
  };

  employees
    .filter((e) => e.status !== "Exited")
    .forEach((emp) => {
      const joinedMs = new Date(emp.dateOfJoining).getTime();
      if (Number.isNaN(joinedMs)) return;
      const months = (now - joinedMs) / (1000 * 60 * 60 * 24 * 30.44);
      if (months < 6) buckets["< 6m"] += 1;
      else if (months < 12) buckets["6m – 1y"] += 1;
      else if (months < 24) buckets["1y – 2y"] += 1;
      else if (months < 36) buckets["2y – 3y"] += 1;
      else buckets["3y+"] += 1;
    });

  return Object.entries(buckets).map(([bucket, count]) => ({ bucket, count }));
}

export function computeHiringVsExitsTrend(
  employees: Employee[],
  monthsBack = 6
): MonthlyFlowPoint[] {
  const now = new Date();
  const points: MonthlyFlowPoint[] = [];

  for (let i = monthsBack - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString("en-US", {
      month: "short",
      year: "2-digit",
    });

    const hires = employees.filter((e) => e.dateOfJoining.startsWith(ym)).length;
    const exits = employees.filter(
      (e) => e.exitDate && e.exitDate.startsWith(ym)
    ).length;

    points.push({
      month: label,
      hires,
      exits,
      net: hires - exits,
    });
  }

  return points;
}

export function computeUpcomingMilestones(
  employees: Employee[],
  goals: PerformanceGoal[]
): MilestoneItem[] {
  const items: MilestoneItem[] = [];
  const todayIso = new Date().toISOString().slice(0, 10);

  employees
    .filter((e) => e.status === "Onboarding")
    .forEach((emp) => {
      items.push({
        id: `ms-onb-${emp.id}`,
        type: "onboarding",
        title: `${emp.fullName} is onboarding`,
        subtitle: `${emp.designation} · ${emp.department} (${emp.location})`,
        dateLabel: `Joined ${emp.dateOfJoining}`,
        href: `/app/employees/${emp.id}`,
        tone: "info",
      });
    });

  employees
    .filter((e) => e.status === "Offboarding")
    .forEach((emp) => {
      items.push({
        id: `ms-off-${emp.id}`,
        type: "offboarding",
        title: `Offboarding in progress: ${emp.fullName}`,
        subtitle: `${emp.designation} · ${emp.department}`,
        dateLabel: "Checklist active",
        href: `/app/employees/${emp.id}`,
        tone: "danger",
      });
    });

  goals
    .filter((g) => g.status !== "Completed" && g.dueDate < todayIso)
    .forEach((goal) => {
      items.push({
        id: `ms-goal-${goal.id}`,
        type: "overdue-goal",
        title: `Overdue goal: ${goal.title}`,
        subtitle: `${goal.employeeName} · ${goal.department} (${goal.progress}%)`,
        dateLabel: `Due ${goal.dueDate}`,
        href: "/app/performance",
        tone: "warning",
      });
    });

  return items;
}
