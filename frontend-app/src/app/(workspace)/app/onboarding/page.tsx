"use client";

import * as React from "react";
import { Sparkles, CheckCircle2, Plus } from "lucide-react";
import { toast } from "sonner";
import { useEmployees } from "@/hooks/use-workspace-data";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface ChecklistTask {
  id: string;
  phase: "30-Day" | "60-Day" | "90-Day";
  title: string;
  done: boolean;
}

function buildDefaultTasks(roleTitle: string, department: string): ChecklistTask[] {
  return [
    {
      id: "t1",
      phase: "30-Day",
      title: `Complete workspace access & ${department} handbook walkthrough`,
      done: true,
    },
    {
      id: "t2",
      phase: "30-Day",
      title: `Align with manager on ${roleTitle} day-1 expectations`,
      done: false,
    },
    {
      id: "t3",
      phase: "60-Day",
      title: "Ship initial cross-functional deliverable & gather peer feedback",
      done: false,
    },
    {
      id: "t4",
      phase: "90-Day",
      title: "Complete 90-day onboarding check-in and set next-cycle goals",
      done: false,
    },
  ];
}

export default function OnboardingPage() {
  const { data: employees = [] } = useEmployees();
  const candidates = employees.filter(
    (e) => e.status === "Onboarding" || e.status === "Active"
  );

  const [selectedEmpId, setSelectedEmpId] = React.useState<string>("");
  const activeEmpId = selectedEmpId || (candidates[0]?.id ?? "");

  const selectedEmployee = React.useMemo(
    () => candidates.find((e) => e.id === activeEmpId) ?? candidates[0] ?? null,
    [candidates, activeEmpId]
  );

  const [tasksByEmp, setTasksByEmp] = React.useState<Record<string, ChecklistTask[]>>({});
  const [newTaskTitle, setNewTaskTitle] = React.useState("");
  const [newTaskPhase, setNewTaskPhase] = React.useState<"30-Day" | "60-Day" | "90-Day">("30-Day");

  const currentTasks = React.useMemo(() => {
    if (!selectedEmployee) return [];
    return (
      tasksByEmp[selectedEmployee.id] ??
      buildDefaultTasks(selectedEmployee.designation, selectedEmployee.department)
    );
  }, [selectedEmployee, tasksByEmp]);

  const completedCount = currentTasks.filter((t) => t.done).length;
  const pct =
    currentTasks.length > 0
      ? Math.round((completedCount / currentTasks.length) * 100)
      : 0;

  function toggleTask(taskId: string) {
    if (!selectedEmployee) return;
    const base =
      tasksByEmp[selectedEmployee.id] ??
      buildDefaultTasks(selectedEmployee.designation, selectedEmployee.department);
    const updated = base.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t));
    setTasksByEmp((prev) => ({ ...prev, [selectedEmployee.id]: updated }));
  }

  function addTask(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedEmployee || !newTaskTitle.trim()) return;
    const base =
      tasksByEmp[selectedEmployee.id] ??
      buildDefaultTasks(selectedEmployee.designation, selectedEmployee.department);
    const next: ChecklistTask = {
      id: `t-${Date.now()}`,
      phase: newTaskPhase,
      title: newTaskTitle.trim(),
      done: false,
    };
    setTasksByEmp((prev) => ({ ...prev, [selectedEmployee.id]: [...base, next] }));
    setNewTaskTitle("");
    toast.success("Added onboarding milestone");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            30-60-90 Day Onboarding
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Role-tailored onboarding milestones and task completion tracking
          </p>
        </div>
        {selectedEmployee && (
          <Badge variant="primary">
            {completedCount}/{currentTasks.length} tasks ({pct}%)
          </Badge>
        )}
      </div>

      {!selectedEmployee ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No employees available for onboarding plans yet.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" />
                  Select Team Member
                </CardTitle>
                <CardDescription>Choose a hire to view or customize milestones</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {candidates.map((emp) => {
                const isSelected = emp.id === selectedEmployee.id;
                return (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => setSelectedEmpId(emp.id)}
                    className={`w-full rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                      isSelected
                        ? "border-primary bg-primary-soft text-foreground font-medium"
                        : "border-border bg-surface text-muted-foreground hover:bg-surface-subtle hover:text-foreground"
                    }`}
                  >
                    <div className="font-medium text-foreground">{emp.fullName}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {emp.designation} · {emp.department}
                    </div>
                  </button>
                );
              })}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <div>
                <CardTitle>
                  {selectedEmployee.fullName} — 30-60-90 Roadmap
                </CardTitle>
                <CardDescription>
                  {selectedEmployee.designation} · {selectedEmployee.department}
                </CardDescription>
              </div>
              <Badge variant="neutral">{pct}% complete</Badge>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                {currentTasks.map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => toggleTask(task.id)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg border border-border p-3 text-left text-xs hover:bg-surface-subtle"
                  >
                    <span className="flex items-center gap-2.5">
                      <CheckCircle2
                        className={`h-4 w-4 shrink-0 ${
                          task.done ? "text-success" : "text-muted-foreground/50"
                        }`}
                      />
                      <span
                        className={
                          task.done
                            ? "line-through text-muted-foreground"
                            : "font-medium text-foreground"
                        }
                      >
                        {task.title}
                      </span>
                    </span>
                    <Badge variant="neutral">{task.phase}</Badge>
                  </button>
                ))}
              </div>

              <form onSubmit={addTask} className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                <select
                  value={newTaskPhase}
                  onChange={(e) =>
                    setNewTaskPhase(e.target.value as "30-Day" | "60-Day" | "90-Day")
                  }
                  aria-label="Milestone phase"
                  className="rounded-md border border-border bg-surface px-2.5 py-2 text-xs text-foreground"
                >
                  <option value="30-Day">30-Day</option>
                  <option value="60-Day">60-Day</option>
                  <option value="90-Day">90-Day</option>
                </select>
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Add custom milestone task..."
                  className="flex-1 min-w-[180px] rounded-md border border-border bg-surface px-3 py-2 text-xs text-foreground"
                />
                <Button type="submit" size="sm">
                  <Plus className="h-3.5 w-3.5" />
                  Add task
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
