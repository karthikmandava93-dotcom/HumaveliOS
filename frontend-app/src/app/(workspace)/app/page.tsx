"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Briefcase,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Target,
  TrendingUp,
  UserPlus,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useAuth } from "@/components/providers/app-providers";
import {
  useAuditLogs,
  useCandidates,
  useEmployees,
  useGoals,
} from "@/hooks/use-workspace-data";
import {
  computeDepartmentBreakdown,
  computeHiringVsExitsTrend,
  computeUpcomingMilestones,
  computeWorkforceSummary,
} from "@/lib/analytics";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRelativeTime, formatRoleLabel } from "@/lib/utils";

export default function OverviewPage() {
  const { user } = useAuth();
  const { data: employees = [], isLoading: empLoading } = useEmployees();
  const { data: candidates = [], isLoading: candLoading } = useCandidates();
  const { data: goals = [], isLoading: goalsLoading } = useGoals();
  const { data: auditLogs = [] } = useAuditLogs();

  const isLoading = empLoading || candLoading || goalsLoading;

  const summary = React.useMemo(
    () => computeWorkforceSummary(employees, candidates, goals),
    [employees, candidates, goals]
  );

  const deptBreakdown = React.useMemo(
    () => computeDepartmentBreakdown(employees),
    [employees]
  );

  const flowTrend = React.useMemo(
    () => computeHiringVsExitsTrend(employees, 6),
    [employees]
  );

  const milestones = React.useMemo(
    () => computeUpcomingMilestones(employees, goals),
    [employees, goals]
  );

  const maxDeptActive = Math.max(1, ...deptBreakdown.map((d) => d.active));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              Welcome back, {user.name}
            </h1>
            <Badge variant="primary">{formatRoleLabel(user.role)}</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Live snapshot of workforce health, hiring momentum, and items needing
            attention.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/app/employees">
            <Button variant="secondary" size="sm">
              <Users className="h-3.5 w-3.5" />
              Directory
            </Button>
          </Link>
          <Link href="/app/analytics">
            <Button size="sm">
              <BarChart3 className="h-3.5 w-3.5" />
              People Analytics
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Strip */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Active Workforce</span>
                <Users className="h-4 w-4 text-primary" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-semibold tabular-nums text-foreground">
                  {summary.activeCount}
                </span>
                <span className="text-xs text-muted-foreground">
                  / {summary.totalEmployees} total
                </span>
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {summary.onboardingCount} onboarding · {summary.onLeaveCount} on leave
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Retention Rate</span>
                <TrendingUp className="h-4 w-4 text-success" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-semibold tabular-nums text-foreground">
                  {summary.retentionRate !== null ? `${summary.retentionRate}%` : "—"}
                </span>
                <Badge variant="success">Healthy</Badge>
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {summary.exitedCount} exited · {summary.offboardingCount} offboarding
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Avg Performance</span>
                <Target className="h-4 w-4 text-info" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-semibold tabular-nums text-foreground">
                  {summary.avgPerformanceScore !== null
                    ? summary.avgPerformanceScore
                    : "—"}
                </span>
                <span className="text-xs text-muted-foreground">/ 100</span>
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Across {summary.ratedCount} rated active employees
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Open ATS Pipeline</span>
                <Briefcase className="h-4 w-4 text-warning" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-semibold tabular-nums text-foreground">
                  {summary.openPipelineCount}
                </span>
                <span className="text-xs text-muted-foreground">active candidates</span>
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {summary.overdueGoalsCount} overdue goal(s) in current cycle
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Main Charts & Department Mix */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Hiring vs. Exits (Last 6 Months)</CardTitle>
              <CardDescription>
                Monthly joiners compared against recorded exits
              </CardDescription>
            </div>
            <Link
              href="/app/analytics"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              Full analytics
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="h-64 pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={flowTrend} barGap={6}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="hsl(var(--border))"
                />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
                  axisLine={false}
                  tickLine={false}
                  width={28}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "hsl(var(--surface))",
                    borderColor: "hsl(var(--border))",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                />
                <Bar
                  dataKey="hires"
                  name="Hires"
                  fill="hsl(var(--primary))"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="exits"
                  name="Exits"
                  fill="hsl(var(--danger))"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Headcount by Department</CardTitle>
              <CardDescription>Active + onboarding team distribution</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3.5">
            {deptBreakdown.map((dept) => {
              const pct = Math.round((dept.active / maxDeptActive) * 100);
              return (
                <div key={dept.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">{dept.name}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {dept.active} active
                      {dept.avgScore !== null ? ` · ${dept.avgScore} avg` : ""}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      {/* Attention Items & Recent Activity */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-warning" />
                Items Needing Attention
              </CardTitle>
              <CardDescription>
                Active onboarding, offboarding checklists, and overdue goals
              </CardDescription>
            </div>
            <Badge variant="neutral">{milestones.length}</Badge>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {milestones.length === 0 ? (
              <div className="flex items-center gap-2 rounded-md border border-border bg-surface-subtle p-4 text-xs text-muted-foreground">
                <CheckCircle2 className="h-4 w-4 text-success" />
                Everything is on track. No pending operational alerts.
              </div>
            ) : (
              milestones.map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 transition-colors hover:bg-surface-subtle"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-foreground">
                      {item.title}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {item.subtitle}
                    </div>
                  </div>
                  <Badge variant={item.tone}>{item.dateLabel}</Badge>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-primary" />
                Recent Workspace Activity
              </CardTitle>
              <CardDescription>
                Latest audit-logged changes across modules
              </CardDescription>
            </div>
            {user.role === "admin" && (
              <Link
                href="/app/activity-logs"
                className="text-xs font-medium text-primary hover:underline"
              >
                View all
              </Link>
            )}
          </CardHeader>
          <CardContent className="space-y-2.5">
            {auditLogs.slice(0, 5).map((log) => (
              <div
                key={log.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-border p-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-foreground">{log.summary}</div>
                  <div className="mt-0.5 text-muted-foreground">
                    {log.actorEmail} · {log.module}
                  </div>
                </div>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {formatRelativeTime(log.timestamp)}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Quick Actions Footer */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Link
          href="/app/employees"
          className="flex items-center justify-between rounded-lg border border-border bg-surface p-4 text-sm font-medium hover:border-border-strong transition-colors"
        >
          <span className="flex items-center gap-2.5">
            <UserPlus className="h-4 w-4 text-primary" />
            Manage Employees 360
          </span>
          <ArrowRight className="h-4 w-4 text-muted-foreground" />
        </Link>
        <Link
          href="/app/recruitment"
          className="flex items-center justify-between rounded-lg border border-border bg-surface p-4 text-sm font-medium hover:border-border-strong transition-colors"
        >
          <span className="flex items-center gap-2.5">
            <Briefcase className="h-4 w-4 text-primary" />
            Review ATS Pipeline
          </span>
          <ArrowRight className="h-4 w-4 text-muted-foreground" />
        </Link>
        <Link
          href="/app/users"
          className="flex items-center justify-between rounded-lg border border-border bg-surface p-4 text-sm font-medium hover:border-border-strong transition-colors"
        >
          <span className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-primary" />
            Configure Roles &amp; Access
          </span>
          <ArrowRight className="h-4 w-4 text-muted-foreground" />
        </Link>
      </div>
    </div>
  );
}
