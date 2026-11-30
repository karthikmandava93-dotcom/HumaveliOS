"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  GitBranch,
  LogOut,
  Search,
  UserCheck,
} from "lucide-react";
import { useEmployees } from "@/hooks/use-workspace-data";
import { useTransitionEmployeeLifecycle } from "@/hooks/use-lifecycle-data";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ALLOWED_STATUS_TRANSITIONS,
  type Employee,
  type EmployeeStatus,
} from "@/types/domain";
import { formatDate } from "@/lib/utils";

const EXIT_REASONS = [
  "Career Growth",
  "Compensation",
  "Relocation",
  "Higher Education",
  "Personal",
  "Other",
] as const;

const STATUS_BADGE: Record<
  EmployeeStatus,
  "success" | "info" | "warning" | "danger" | "neutral"
> = {
  Active: "success",
  Onboarding: "info",
  "On Leave": "warning",
  Offboarding: "danger",
  Exited: "neutral",
};

export default function LifecyclePage() {
  const { data: employees = [], isLoading } = useEmployees();
  const transition = useTransitionEmployeeLifecycle();

  const [search, setSearch] = React.useState("");
  const [stageFilter, setStageFilter] = React.useState<"all" | EmployeeStatus>("all");

  const [exitTarget, setExitTarget] = React.useState<Employee | null>(null);
  const [exitDate, setExitDate] = React.useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [exitReason, setExitReason] = React.useState<string>("Career Growth");

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (stageFilter !== "all" && e.status !== stageFilter) return false;
      if (!q) return true;
      return (
        e.fullName.toLowerCase().includes(q) ||
        e.employeeCode.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q)
      );
    });
  }, [employees, search, stageFilter]);

  const onboardingCount = employees.filter((e) => e.status === "Onboarding").length;
  const onLeaveCount = employees.filter((e) => e.status === "On Leave").length;
  const offboardingCount = employees.filter((e) => e.status === "Offboarding").length;
  const exitedCount = employees.filter((e) => e.status === "Exited").length;

  const handleStatusChange = (emp: Employee, nextStatus: EmployeeStatus) => {
    if (nextStatus === "Exited") {
      setExitTarget(emp);
      setExitDate(new Date().toISOString().slice(0, 10));
      setExitReason("Career Growth");
      return;
    }
    transition.mutate({ employeeId: emp.id, nextStatus });
  };

  const confirmExit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exitTarget) return;
    await transition.mutateAsync({
      employeeId: exitTarget.id,
      nextStatus: "Exited",
      exitDate,
      exitReason,
    });
    setExitTarget(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Lifecycle &amp; Exits
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage onboarding completion, leave, offboarding, and recorded exits
          with full audit history.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Onboarding</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums text-info">
              {onboardingCount}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">On Leave</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums text-warning">
              {onLeaveCount}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Offboarding</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums text-danger">
              {offboardingCount}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Exited</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums">
              {exitedCount}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-primary" />
              Employee Lifecycle Transitions
            </CardTitle>
            <CardDescription>
              Transitions enforce allowed lifecycle states; Exited requires an
              exit date and reason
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
                placeholder="Search employee name, code, or department..."
                className="w-full rounded-md border border-border bg-surface pl-9 pr-3 py-2 text-sm text-foreground"
              />
            </div>

            <select
              value={stageFilter}
              onChange={(e) =>
                setStageFilter(e.target.value as "all" | EmployeeStatus)
              }
              aria-label="Filter by lifecycle stage"
              className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
            >
              <option value="all">All stages</option>
              <option value="Onboarding">Onboarding</option>
              <option value="Active">Active</option>
              <option value="On Leave">On Leave</option>
              <option value="Offboarding">Offboarding</option>
              <option value="Exited">Exited</option>
            </select>
          </div>

          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-surface-subtle text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5">Employee</th>
                    <th className="px-3 py-2.5">Department</th>
                    <th className="px-3 py-2.5">Current Stage</th>
                    <th className="px-3 py-2.5">Exit Details</th>
                    <th className="px-3 py-2.5 text-right">Next Transition</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((emp) => {
                    const allowedNext = ALLOWED_STATUS_TRANSITIONS[emp.status];
                    return (
                      <tr key={emp.id} className="hover:bg-surface-subtle/60">
                        <td className="px-3 py-2.5">
                          <Link
                            href={`/app/employees/${emp.id}`}
                            className="font-medium text-foreground hover:text-primary hover:underline"
                          >
                            {emp.fullName}
                          </Link>
                          <div className="text-xs text-muted-foreground">
                            {emp.employeeCode} · Joined {formatDate(emp.dateOfJoining)}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-xs">
                          <div className="text-foreground">{emp.department}</div>
                          <div className="text-muted-foreground">{emp.location}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge variant={STATUS_BADGE[emp.status]}>{emp.status}</Badge>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-muted-foreground">
                          {emp.status === "Exited" ? (
                            <span>
                              {emp.exitReason ?? "Other"} ·{" "}
                              {emp.exitDate ? formatDate(emp.exitDate) : "—"}
                            </span>
                          ) : (
                            <span>—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center justify-end gap-1.5">
                            {allowedNext.length === 0 ? (
                              <span className="text-xs text-muted-foreground">
                                Terminal state
                              </span>
                            ) : (
                              allowedNext.map((nextSt) => (
                                <Button
                                  key={nextSt}
                                  size="sm"
                                  variant={nextSt === "Exited" ? "danger" : "secondary"}
                                  onClick={() => handleStatusChange(emp, nextSt)}
                                >
                                  {nextSt === "Exited" ? (
                                    <LogOut className="h-3 w-3" />
                                  ) : (
                                    <UserCheck className="h-3 w-3" />
                                  )}
                                  {nextSt}
                                  <ArrowRight className="h-3 w-3" />
                                </Button>
                              ))
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(exitTarget)}
        onOpenChange={(open) => {
          if (!open) setExitTarget(null);
        }}
        title={`Record exit — ${exitTarget?.fullName ?? ""}`}
        description="Provide the last working day and exit reason to mark this employee as Exited."
        maxWidthClassName="max-w-md"
      >
        <form onSubmit={confirmExit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-foreground">
              Exit date
            </label>
            <input
              type="date"
              value={exitDate}
              onChange={(e) => setExitDate(e.target.value)}
              required
              className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground">
              Exit reason
            </label>
            <select
              value={exitReason}
              onChange={(e) => setExitReason(e.target.value)}
              className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
            >
              {EXIT_REASONS.map((reason) => (
                <option key={reason} value={reason}>
                  {reason}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setExitTarget(null)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="danger" size="sm">
              Confirm exit
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
