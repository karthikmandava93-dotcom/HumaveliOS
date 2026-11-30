"use client";

import * as React from "react";
import {
  BarChart3,
  Download,
  Filter,
  MapPin,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import {
  useCandidates,
  useEmployees,
  useGoals,
} from "@/hooks/use-workspace-data";
import {
  computeDepartmentBreakdown,
  computeEmploymentTypeBreakdown,
  computeHiringVsExitsTrend,
  computeLocationBreakdown,
  computeTenureDistribution,
  computeWorkforceSummary,
} from "@/lib/analytics";
import { DEPARTMENTS, LOCATIONS } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const PIE_COLORS = [
  "hsl(var(--primary))",
  "hsl(var(--info))",
  "hsl(var(--success))",
  "hsl(var(--warning))",
  "hsl(var(--danger))",
];

export default function PeopleAnalyticsPage() {
  const { data: employees = [], isLoading: empLoading } = useEmployees();
  const { data: candidates = [], isLoading: candLoading } = useCandidates();
  const { data: goals = [], isLoading: goalsLoading } = useGoals();

  const [deptFilter, setDeptFilter] = React.useState("all");
  const [locationFilter, setLocationFilter] = React.useState("all");
  const [monthsRange, setMonthsRange] = React.useState<number>(6);

  const isLoading = empLoading || candLoading || goalsLoading;

  const filteredEmployees = React.useMemo(() => {
    return employees.filter((e) => {
      if (deptFilter !== "all" && e.department !== deptFilter) return false;
      if (locationFilter !== "all" && e.location !== locationFilter) return false;
      return true;
    });
  }, [employees, deptFilter, locationFilter]);

  const summary = React.useMemo(
    () => computeWorkforceSummary(filteredEmployees, candidates, goals),
    [filteredEmployees, candidates, goals]
  );

  const deptBreakdown = React.useMemo(
    () => computeDepartmentBreakdown(filteredEmployees),
    [filteredEmployees]
  );

  const locationBreakdown = React.useMemo(
    () => computeLocationBreakdown(filteredEmployees),
    [filteredEmployees]
  );

  const typeBreakdown = React.useMemo(
    () => computeEmploymentTypeBreakdown(filteredEmployees),
    [filteredEmployees]
  );

  const tenureData = React.useMemo(
    () => computeTenureDistribution(filteredEmployees),
    [filteredEmployees]
  );

  const flowTrend = React.useMemo(
    () => computeHiringVsExitsTrend(filteredEmployees, monthsRange),
    [filteredEmployees, monthsRange]
  );

  const handleExportReport = React.useCallback(() => {
    const headers = [
      "Department",
      "Total Records",
      "Active Headcount",
      "Average Performance Score",
    ];
    const rows = deptBreakdown.map((d) => [
      d.name,
      d.count,
      d.active,
      d.avgScore ?? "Not rated",
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `humavelios-people-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Exported People Analytics summary to CSV");
  }, [deptBreakdown]);

  // Wire Topbar "Export report" button
  React.useEffect(() => {
    window.addEventListener("humavelios:export-analytics", handleExportReport);
    return () =>
      window.removeEventListener("humavelios:export-analytics", handleExportReport);
  }, [handleExportReport]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            People Analytics
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Workforce composition, retention, tenure distribution, and hiring velocity.
          </p>
        </div>

        <Button size="sm" variant="secondary" onClick={handleExportReport}>
          <Download className="h-3.5 w-3.5" />
          Export CSV report
        </Button>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Filter className="h-3.5 w-3.5" />
            Slice by:
          </div>

          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            aria-label="Filter analytics by department"
            className="rounded-md border border-border bg-surface px-3 py-1.5 text-xs text-foreground"
          >
            <option value="all">All departments</option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            aria-label="Filter analytics by location"
            className="rounded-md border border-border bg-surface px-3 py-1.5 text-xs text-foreground"
          >
            <option value="all">All locations</option>
            {LOCATIONS.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>

          <select
            value={monthsRange}
            onChange={(e) => setMonthsRange(Number(e.target.value))}
            aria-label="Select trend window"
            className="rounded-md border border-border bg-surface px-3 py-1.5 text-xs text-foreground"
          >
            <option value={6}>Last 6 months</option>
            <option value={12}>Last 12 months</option>
          </select>

          {(deptFilter !== "all" || locationFilter !== "all") && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setDeptFilter("all");
                setLocationFilter("all");
              }}
            >
              Reset
            </Button>
          )}
        </CardContent>
      </Card>

      {/* KPI Summary */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Active Headcount</span>
                <Users className="h-4 w-4 text-primary" />
              </div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">
                {summary.activeCount + summary.onboardingCount}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {summary.activeCount} active · {summary.onboardingCount} onboarding
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Retention Rate</span>
                <TrendingUp className="h-4 w-4 text-success" />
              </div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">
                {summary.retentionRate !== null
                  ? `${summary.retentionRate}%`
                  : "Not enough data"}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {summary.exitedCount} exited in slice
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Avg Performance</span>
                <BarChart3 className="h-4 w-4 text-info" />
              </div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">
                {summary.avgPerformanceScore !== null
                  ? `${summary.avgPerformanceScore} / 100`
                  : "Not rated"}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {summary.ratedCount} rated active employee(s)
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Locations Active</span>
                <MapPin className="h-4 w-4 text-warning" />
              </div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">
                {locationBreakdown.length}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {locationBreakdown.map((l) => l.name).join(", ") || "—"}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Row 1: Net Flow + Headcount by Department */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Hiring vs. Exits Trend</CardTitle>
              <CardDescription>
                Monthly joiners and exits over the last {monthsRange} months
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="h-64 pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={flowTrend}>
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
                <Area
                  type="monotone"
                  dataKey="hires"
                  name="Hires"
                  stroke="hsl(var(--primary))"
                  fill="hsl(var(--primary-soft))"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="exits"
                  name="Exits"
                  stroke="hsl(var(--danger))"
                  fill="hsl(var(--danger-soft))"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Active Headcount by Department</CardTitle>
              <CardDescription>Current non-exited team size per function</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="h-64 pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deptBreakdown} layout="vertical" margin={{ left: 16 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  horizontal={false}
                  stroke="hsl(var(--border))"
                />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  tick={{ fontSize: 12, fill: "hsl(var(--foreground))" }}
                  axisLine={false}
                  tickLine={false}
                  width={92}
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
                  dataKey="active"
                  name="Active"
                  fill="hsl(var(--primary))"
                  radius={[0, 4, 4, 0]}
                  barSize={20}
                />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Row 2: Tenure Distribution + Location & Employment Type Breakdown */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Tenure Distribution</CardTitle>
              <CardDescription>
                Active workforce grouped by length of service
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="h-60 pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={tenureData}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="hsl(var(--border))"
                />
                <XAxis
                  dataKey="bucket"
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
                  dataKey="count"
                  name="Employees"
                  fill="hsl(var(--info))"
                  radius={[4, 4, 0, 0]}
                  barSize={36}
                />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Location &amp; Contract Mix</CardTitle>
              <CardDescription>Active distribution across hubs</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="h-40">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={locationBreakdown}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={38}
                    outerRadius={62}
                    paddingAngle={3}
                  >
                    {locationBreakdown.map((entry, idx) => (
                      <Cell
                        key={entry.name}
                        fill={PIE_COLORS[idx % PIE_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "hsl(var(--surface))",
                      borderColor: "hsl(var(--border))",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="flex flex-wrap gap-1.5 border-t border-border pt-3">
              {typeBreakdown.map((item) => (
                <Badge key={item.name} variant="neutral">
                  {item.name}: {item.value}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
