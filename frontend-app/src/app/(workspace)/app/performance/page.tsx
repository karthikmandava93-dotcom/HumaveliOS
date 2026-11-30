"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  Pencil,
  Plus,
  Search,
  Target,
  Trash2,
} from "lucide-react";
import {
  useEmployees,
  useGoals,
} from "@/hooks/use-workspace-data";
import {
  useDeleteGoal,
  useUpdateGoalProgress,
} from "@/hooks/use-performance-data";
import { GoalFormModal } from "@/components/performance/goal-form-modal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { DEPARTMENTS, type GoalPriority, type GoalStatus, type PerformanceGoal } from "@/types/domain";
import { cn, formatDate } from "@/lib/utils";

const STATUS_BADGE: Record<GoalStatus, "neutral" | "info" | "success" | "warning"> = {
  "Not Started": "neutral",
  "In Progress": "info",
  Completed: "success",
  "On Hold": "warning",
};

const PRIORITY_BADGE: Record<GoalPriority, "neutral" | "info" | "danger"> = {
  Low: "neutral",
  Medium: "info",
  High: "danger",
};

export default function PerformancePage() {
  const { data: goals = [], isLoading: goalsLoading } = useGoals();
  const { data: employees = [], isLoading: empLoading } = useEmployees();
  const updateProgress = useUpdateGoalProgress();
  const deleteGoal = useDeleteGoal();

  const [search, setSearch] = React.useState("");
  const [cycleFilter, setCycleFilter] = React.useState("all");
  const [deptFilter, setDeptFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");

  const [formOpen, setFormOpen] = React.useState(false);
  const [editingGoal, setEditingGoal] = React.useState<PerformanceGoal | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState<PerformanceGoal | null>(null);

  const isLoading = goalsLoading || empLoading;
  const todayIso = new Date().toISOString().slice(0, 10);

  React.useEffect(() => {
    const handler = () => {
      setEditingGoal(null);
      setFormOpen(true);
    };
    window.addEventListener("humavelios:add-goal", handler);
    return () => window.removeEventListener("humavelios:add-goal", handler);
  }, []);

  const cycles = React.useMemo(() => {
    const set = new Set(goals.map((g) => g.cycle));
    return Array.from(set);
  }, [goals]);

  const filteredGoals = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return goals.filter((g) => {
      if (cycleFilter !== "all" && g.cycle !== cycleFilter) return false;
      if (deptFilter !== "all" && g.department !== deptFilter) return false;
      if (statusFilter !== "all" && g.status !== statusFilter) return false;
      if (!q) return true;
      return (
        g.title.toLowerCase().includes(q) ||
        g.employeeName.toLowerCase().includes(q) ||
        g.department.toLowerCase().includes(q)
      );
    });
  }, [goals, search, cycleFilter, deptFilter, statusFilter]);

  const totalGoals = goals.length;
  const completedGoals = goals.filter((g) => g.status === "Completed").length;
  const overdueGoals = goals.filter(
    (g) => g.status !== "Completed" && g.dueDate < todayIso
  ).length;
  const avgProgress =
    totalGoals > 0
      ? Math.round(goals.reduce((s, g) => s + g.progress, 0) / totalGoals)
      : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Performance &amp; Goals
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Align team OKRs, track completion progress, and flag overdue deliverables.
          </p>
        </div>

        <Button
          size="sm"
          onClick={() => {
            setEditingGoal(null);
            setFormOpen(true);
          }}
        >
          <Plus className="h-3.5 w-3.5" />
          New goal
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Total Goals</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums">
              {totalGoals}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Average Progress</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums text-primary">
              {avgProgress}%
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Completed</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums text-success">
              {completedGoals}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Overdue</div>
            <div
              className={cn(
                "mt-1.5 text-2xl font-semibold tabular-nums",
                overdueGoals > 0 ? "text-danger" : "text-foreground"
              )}
            >
              {overdueGoals}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters & Goals List */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Cycle Goals &amp; Check-ins</CardTitle>
            <CardDescription>
              Adjust progress inline or open a goal to edit details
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
                placeholder="Search goal title or owner..."
                className="w-full rounded-md border border-border bg-surface pl-9 pr-3 py-2 text-sm text-foreground"
              />
            </div>

            <select
              value={cycleFilter}
              onChange={(e) => setCycleFilter(e.target.value)}
              aria-label="Filter by cycle"
              className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
            >
              <option value="all">All cycles</option>
              {cycles.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              aria-label="Filter by department"
              className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
            >
              <option value="all">All departments</option>
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
              className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
            >
              <option value="all">All statuses</option>
              <option value="Not Started">Not Started</option>
              <option value="In Progress">In Progress</option>
              <option value="Completed">Completed</option>
              <option value="On Hold">On Hold</option>
            </select>
          </div>

          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-24 w-full" />
              ))}
            </div>
          ) : filteredGoals.length === 0 ? (
            <EmptyState
              icon={Target}
              title="No goals match these filters"
              description="Create a new goal or clear your active filters."
              actionLabel="Create goal"
              onAction={() => {
                setEditingGoal(null);
                setFormOpen(true);
              }}
            />
          ) : (
            <div className="space-y-3">
              {filteredGoals.map((goal) => {
                const isOverdue =
                  goal.status !== "Completed" && goal.dueDate < todayIso;
                return (
                  <div
                    key={goal.id}
                    className={cn(
                      "rounded-lg border bg-surface p-4 transition-colors",
                      isOverdue ? "border-danger/50" : "border-border"
                    )}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-foreground">
                            {goal.title}
                          </span>
                          <Badge variant={STATUS_BADGE[goal.status]}>
                            {goal.status}
                          </Badge>
                          <Badge variant={PRIORITY_BADGE[goal.priority]}>
                            {goal.priority}
                          </Badge>
                          {isOverdue && (
                            <Badge variant="danger">
                              <AlertCircle className="h-3 w-3" />
                              Overdue
                            </Badge>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Owner: <span className="font-medium text-foreground">{goal.employeeName}</span> ·{" "}
                          {goal.department} · {goal.cycle} · Due{" "}
                          <span className="tabular-nums">{formatDate(goal.dueDate)}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        {goal.status !== "Completed" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              updateProgress.mutate({ id: goal.id, progress: 100 })
                            }
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                            Mark complete
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Edit ${goal.title}`}
                          onClick={() => {
                            setEditingGoal(goal);
                            setFormOpen(true);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete ${goal.title}`}
                          onClick={() => setConfirmDelete(goal)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-danger" />
                        </Button>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-3">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={goal.progress}
                        aria-label={`Progress for ${goal.title}`}
                        onChange={(e) =>
                          updateProgress.mutate({
                            id: goal.id,
                            progress: Number(e.target.value),
                          })
                        }
                        className="h-2 flex-1 cursor-pointer accent-primary"
                      />
                      <span className="w-12 text-right text-xs font-semibold tabular-nums text-foreground">
                        {goal.progress}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <GoalFormModal
        open={formOpen}
        onOpenChange={setFormOpen}
        goal={editingGoal}
        employees={employees}
      />

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null);
        }}
        title="Delete goal?"
        description={`Remove "${confirmDelete?.title ?? ""}" from Performance & Goals. You can undo immediately from the toast notification.`}
        confirmLabel="Delete"
        variant="danger"
        loading={deleteGoal.isPending}
        onConfirm={async () => {
          if (!confirmDelete) return;
          await deleteGoal.mutateAsync(confirmDelete.id);
          setConfirmDelete(null);
        }}
      />
    </div>
  );
}
