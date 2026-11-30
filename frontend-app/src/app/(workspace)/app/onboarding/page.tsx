"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckSquare,
  Sparkles,
  Square,
  UserCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useEmployees } from "@/hooks/use-workspace-data";
import { useLogOnboardingAction } from "@/hooks/use-friction-onboarding-data";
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
import { formatDate } from "@/lib/utils";

interface ChecklistTemplateItem {
  id: string;
  phase: "Day 1" | "Week 1" | "Day 30";
  title: string;
  owner: string;
}

const DEFAULT_CHECKLIST: ChecklistTemplateItem[] = [
  {
    id: "chk-1",
    phase: "Day 1",
    title: "Provision SSO email, Slack, GitHub/workspace tools, and hardware",
    owner: "IT & People Ops",
  },
  {
    id: "chk-2",
    phase: "Day 1",
    title: "Sign employment agreement, NDA, and security policy",
    owner: "People Ops",
  },
  {
    id: "chk-3",
    phase: "Week 1",
    title: "Complete team architecture / workflow walkthrough & buddy intro",
    owner: "Hiring Manager",
  },
  {
    id: "chk-4",
    phase: "Week 1",
    title: "Ship first small PR, doc update, or customer shadow session",
    owner: "New Hire + Buddy",
  },
  {
    id: "chk-5",
    phase: "Day 30",
    title: "Set Q4/Q1 performance goals and complete 30-day check-in",
    owner: "Manager",
  },
];

export default function OnboardingPage() {
  const { data: employees = [], isLoading } = useEmployees();
  const logAction = useLogOnboardingAction();

  const onboardingEmployees = React.useMemo(
    () => employees.filter((e) => e.status === "Onboarding"),
    [employees]
  );

  const [selectedEmpId, setSelectedEmpId] = React.useState<string>("");
  const [completedMap, setCompletedMap] = React.useState<
    Record<string, Record<string, boolean>>
  >({});
  const [aiSummary, setAiSummary] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!selectedEmpId && onboardingEmployees.length > 0) {
      setSelectedEmpId(onboardingEmployees[0].id);
    }
  }, [selectedEmpId, onboardingEmployees]);

  const activeHire =
    onboardingEmployees.find((e) => e.id === selectedEmpId) ??
    onboardingEmployees[0] ??
    employees[0] ??
    null;

  const hireTasks = activeHire ? completedMap[activeHire.id] ?? {} : {};
  const completedCount = DEFAULT_CHECKLIST.filter(
    (item) => hireTasks[item.id]
  ).length;
  const pct = Math.round((completedCount / DEFAULT_CHECKLIST.length) * 100);

  const toggleTask = (task: ChecklistTemplateItem) => {
    if (!activeHire) return;
    const nextCompleted = !hireTasks[task.id];
    setCompletedMap((prev) => ({
      ...prev,
      [activeHire.id]: {
        ...(prev[activeHire.id] ?? {}),
        [task.id]: nextCompleted,
      },
    }));
    logAction.mutate({
      employeeName: activeHire.fullName,
      taskTitle: task.title,
      completed: nextCompleted,
    });
  };

  const generateTailoredPlan = () => {
    if (!activeHire) return;
    setAiSummary(
      `30-Day Ramp Plan for ${activeHire.fullName} (${activeHire.designation}, ${activeHire.department} · ${activeHire.location}): Focus Week 1 on ${activeHire.department} workflows and reporting alignment with ${activeHire.managerName ?? "department leadership"}, then lock 2 measurable 30-day outcomes before Day 30.`
    );
    toast.success(`Generated 30-day onboarding ramp plan for ${activeHire.fullName}`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            AI Onboarding
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Structured Day-1 to Day-30 ramp checklists and tailored onboarding
            briefs for new joiners.
          </p>
        </div>

        <Button size="sm" onClick={generateTailoredPlan} disabled={!activeHire}>
          <Sparkles className="h-3.5 w-3.5" />
          Generate 30-day ramp brief
        </Button>
      </div>

      {/* Onboarding Cohort Selector */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {isLoading ? (
          Array.from({ length: 2 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))
        ) : onboardingEmployees.length === 0 ? (
          <Card className="sm:col-span-2 lg:col-span-3">
            <CardContent className="flex items-center justify-between p-5 text-sm">
              <div className="flex items-center gap-2.5 text-muted-foreground">
                <Users className="h-4 w-4 text-primary" />
                No employees currently in Onboarding status. Showing sample roster
                preview.
              </div>
              <Link href="/app/employees">
                <Button size="sm" variant="secondary">
                  View Employees 360
                </Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          onboardingEmployees.map((hire) => {
            const isSelected = activeHire?.id === hire.id;
            const done = DEFAULT_CHECKLIST.filter(
              (t) => completedMap[hire.id]?.[t.id]
            ).length;
            return (
              <button
                key={hire.id}
                type="button"
                onClick={() => {
                  setSelectedEmpId(hire.id);
                  setAiSummary(null);
                }}
                className={`rounded-lg border p-4 text-left transition-colors ${
                  isSelected
                    ? "border-primary bg-primary-soft/40"
                    : "border-border bg-surface hover:border-border-strong"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-foreground">
                    {hire.fullName}
                  </span>
                  <Badge variant="info">Onboarding</Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {hire.designation} · {hire.department}
                </p>
                <div className="mt-2.5 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>
                    {hire.location} · Joined {formatDate(hire.dateOfJoining)}
                  </span>
                  <span className="font-medium tabular-nums text-foreground">
                    {done}/{DEFAULT_CHECKLIST.length} tasks
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Checklist & Ramp Brief */}
      {activeHire && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <div>
                <CardTitle>
                  Onboarding Checklist — {activeHire.fullName}
                </CardTitle>
                <CardDescription>
                  {completedCount} of {DEFAULT_CHECKLIST.length} milestones
                  completed ({pct}%)
                </CardDescription>
              </div>
              <Link href={`/app/employees/${activeHire.id}`}>
                <Button size="sm" variant="ghost">
                  <UserCheck className="h-3.5 w-3.5" />
                  Open profile
                </Button>
              </Link>
            </CardHeader>
            <CardContent className="space-y-2.5">
              <div className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle mb-3">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>

              {DEFAULT_CHECKLIST.map((task) => {
                const checked = Boolean(hireTasks[task.id]);
                return (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => toggleTask(task)}
                    className="flex w-full items-start gap-3 rounded-lg border border-border bg-surface p-3 text-left hover:bg-surface-subtle transition-colors"
                  >
                    {checked ? (
                      <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                    ) : (
                      <Square className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-sm font-medium ${
                          checked
                            ? "line-through text-muted-foreground"
                            : "text-foreground"
                        }`}
                      >
                        {task.title}
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {task.phase} · Owner: {task.owner}
                      </div>
                    </div>
                  </button>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" />
                  30-Day Ramp Brief
                </CardTitle>
                <CardDescription>
                  Role-aware onboarding guidance for {activeHire.fullName}
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-xs leading-relaxed text-muted-foreground">
              {aiSummary ? (
                <div className="rounded-lg border border-primary/30 bg-primary-soft/50 p-3.5 text-foreground">
                  {aiSummary}
                </div>
              ) : (
                <p>
                  Click <span className="font-medium text-foreground">Generate 30-day ramp brief</span> to tailor Day 1–30 priorities around{" "}
                  <span className="font-medium text-foreground">{activeHire.designation}</span> in{" "}
                  <span className="font-medium text-foreground">{activeHire.department}</span>.
                </p>
              )}
              <div className="border-t border-border pt-3 space-y-1">
                <div>
                  <span className="font-medium text-foreground">Manager:</span>{" "}
                  {activeHire.managerName ?? "Executive / TBD"}
                </div>
                <div>
                  <span className="font-medium text-foreground">Location:</span>{" "}
                  {activeHire.location}
                </div>
                <div>
                  <span className="font-medium text-foreground">Start Date:</span>{" "}
                  {formatDate(activeHire.dateOfJoining)}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
