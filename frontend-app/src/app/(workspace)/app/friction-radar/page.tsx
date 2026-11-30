"use client";

import * as React from "react";
import {
  CheckCircle2,
  Radar,
  Search,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import {
  useCandidates,
  useEmployees,
  useGoals,
} from "@/hooks/use-workspace-data";
import { useUpdateFindingOverride } from "@/hooks/use-friction-onboarding-data";
import { computeFrictionFindings } from "@/lib/friction-radar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import type {
  FindingSeverity,
  FindingStatus,
  FrictionFinding,
} from "@/types/domain";
import { cn } from "@/lib/utils";

const SEVERITY_BADGE: Record<
  FindingSeverity,
  "neutral" | "info" | "warning" | "danger"
> = {
  Low: "info",
  Medium: "warning",
  High: "danger",
  Critical: "danger",
};

const STATUS_BADGE: Record<
  FindingStatus,
  "danger" | "info" | "success" | "neutral"
> = {
  Open: "danger",
  "In Progress": "info",
  Resolved: "success",
  Dismissed: "neutral",
};

const OWNERS = [
  "neha.sharma@humavelios.cv",
  "pooja.hegde@humavelios.cv",
  "aarav.patel@humavelios.cv",
  "rohan.deshmukh@humavelios.cv",
  "admin@humavelios.cv",
];

export default function FrictionRadarPage() {
  const { data: employees = [], isLoading: empLoading } = useEmployees();
  const { data: candidates = [], isLoading: candLoading } = useCandidates();
  const { data: goals = [], isLoading: goalsLoading } = useGoals();
  const updateFinding = useUpdateFindingOverride();

  const [search, setSearch] = React.useState("");
  const [severityFilter, setSeverityFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [, setTick] = React.useState(0);

  const isLoading = empLoading || candLoading || goalsLoading;

  const findings: FrictionFinding[] = React.useMemo(
    () => computeFrictionFindings(employees, candidates, goals),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [employees, candidates, goals, updateFinding.isSuccess]
  );

  const filteredFindings = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return findings.filter((f) => {
      if (severityFilter !== "all" && f.severity !== severityFilter) return false;
      if (statusFilter !== "all" && f.status !== statusFilter) return false;
      if (!q) return true;
      return (
        f.title.toLowerCase().includes(q) ||
        f.evidence.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q)
      );
    });
  }, [findings, search, severityFilter, statusFilter]);

  const openCount = findings.filter((f) => f.status === "Open").length;
  const inProgressCount = findings.filter(
    (f) => f.status === "In Progress"
  ).length;
  const resolvedCount = findings.filter((f) => f.status === "Resolved").length;

  const handleScan = () => {
    setTick((t) => t + 1);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Friction Radar
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Deterministic operational rules surfacing bottlenecks across goals,
            onboarding, hiring, and employee data.
          </p>
        </div>

        <Button size="sm" variant="secondary" onClick={handleScan}>
          <Radar className="h-3.5 w-3.5" />
          Re-evaluate rules
        </Button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Total Findings</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums">
              {findings.length}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Open</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums text-danger">
              {openCount}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">In Progress</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums text-info">
              {inProgressCount}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Resolved</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums text-success">
              {resolvedCount}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters & Findings */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Detected Operational Signals</CardTitle>
            <CardDescription>
              Assign an owner, advance status, or dismiss non-actionable signals
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[210px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search findings, evidence, or category..."
                className="w-full rounded-md border border-border bg-surface pl-9 pr-3 py-2 text-sm text-foreground"
              />
            </div>

            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              aria-label="Filter by severity"
              className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
            >
              <option value="all">All severities</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by finding status"
              className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
            >
              <option value="all">All statuses</option>
              <option value="Open">Open</option>
              <option value="In Progress">In Progress</option>
              <option value="Resolved">Resolved</option>
              <option value="Dismissed">Dismissed</option>
            </select>
          </div>

          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-32 w-full" />
              ))}
            </div>
          ) : filteredFindings.length === 0 ? (
            <EmptyState
              icon={ShieldAlert}
              title="No friction findings match these filters"
              description="Adjust filters or re-evaluate rules to check live workspace signals."
            />
          ) : (
            <div className="space-y-3">
              {filteredFindings.map((finding) => (
                <div
                  key={finding.id}
                  className={cn(
                    "rounded-lg border border-border bg-surface p-4 space-y-3",
                    finding.status === "Resolved" && "opacity-75"
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {finding.ruleId}
                        </span>
                        <span className="text-sm font-semibold text-foreground">
                          {finding.title}
                        </span>
                        <Badge variant={SEVERITY_BADGE[finding.severity]}>
                          {finding.severity}
                        </Badge>
                        <Badge variant={STATUS_BADGE[finding.status]}>
                          {finding.status}
                        </Badge>
                        <Badge variant="neutral">{finding.category}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {finding.evidence}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1.5">
                        <UserCheck className="h-3.5 w-3.5 text-muted-foreground" />
                        <select
                          value={finding.ownerEmail ?? ""}
                          aria-label={`Owner for ${finding.title}`}
                          onChange={(e) =>
                            updateFinding.mutate({
                              findingId: finding.id,
                              findingTitle: finding.title,
                              patch: { ownerEmail: e.target.value || null },
                            })
                          }
                          className="rounded border border-border bg-surface px-2 py-1 text-xs text-foreground"
                        >
                          <option value="">Unassigned</option>
                          {OWNERS.map((email) => (
                            <option key={email} value={email}>
                              {email}
                            </option>
                          ))}
                        </select>
                      </div>

                      {finding.status !== "Resolved" && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            updateFinding.mutate({
                              findingId: finding.id,
                              findingTitle: finding.title,
                              patch: { status: "Resolved" },
                            })
                          }
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                          Resolve
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="rounded-md border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground">
                    <span className="font-medium text-primary">
                      Recommended action:{" "}
                    </span>
                    <span className="text-muted-foreground">
                      {finding.recommendedAction}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
