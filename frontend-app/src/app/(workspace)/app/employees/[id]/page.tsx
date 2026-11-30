"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Briefcase,
  Building2,
  Calendar,
  FileText,
  Mail,
  MapPin,
  Pencil,
  Shield,
  Target,
  UserCheck,
  Users,
} from "lucide-react";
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
import { EmptyState } from "@/components/ui/empty-state";
import { EmployeeFormModal } from "@/components/employees/employee-form-modal";
import { useEmployee, useWorkspaceUsers } from "@/hooks/use-workspace-data";
import { cn, formatDate, formatRoleLabel, formatScore } from "@/lib/utils";
import type { EmployeeStatus } from "@/types/domain";

type ProfileTab =
  | "overview"
  | "performance"
  | "documents"
  | "compensation"
  | "timeline"
  | "access";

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

export default function EmployeeProfilePage() {
  const params = useParams<{ id: string }>();
  const employeeId = params?.id ?? "";

  const { employee, employees, isLoading } = useEmployee(employeeId);
  const { data: users = [] } = useWorkspaceUsers();

  const [tab, setTab] = React.useState<ProfileTab>("overview");
  const [editOpen, setEditOpen] = React.useState(false);

  const directReports = React.useMemo(
    () => employees.filter((e) => e.managerId === employeeId && e.status !== "Exited"),
    [employees, employeeId]
  );

  const linkedAccount = React.useMemo(
    () => users.find((u) => u.employeeId === employeeId) ?? null,
    [users, employeeId]
  );

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!employee) {
    return (
      <div className="space-y-4">
        <Link
          href="/app/employees"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Employees 360
        </Link>
        <EmptyState
          icon={Users}
          title="Employee profile not found"
          description="This record may have been removed or the link is invalid."
        />
      </div>
    );
  }

  const initials = employee.fullName
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0])
    .join("");

  const tabs: Array<{ id: ProfileTab; label: string }> = [
    { id: "overview", label: "Overview" },
    { id: "performance", label: "Performance" },
    { id: "documents", label: "Documents" },
    { id: "compensation", label: "Compensation" },
    { id: "timeline", label: "Timeline" },
    { id: "access", label: "Workspace Access" },
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/app/employees"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Employees 360
        </Link>

        <Button size="sm" variant="secondary" onClick={() => setEditOpen(true)}>
          <Pencil className="h-3.5 w-3.5" />
          Edit profile
        </Button>
      </div>

      <Card>
        <CardContent className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-lg font-semibold text-primary">
                {initials}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg font-semibold tracking-tight text-foreground">
                    {employee.fullName}
                  </h1>
                  <Badge variant={STATUS_BADGE[employee.status]}>
                    {employee.status}
                  </Badge>
                  <Badge variant="neutral">{employee.employeeCode}</Badge>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {employee.designation} · {employee.department}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <Mail className="h-3.5 w-3.5" />
                    {employee.email}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {employee.location}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Briefcase className="h-3.5 w-3.5" />
                    {employee.employmentType}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    Joined {formatDate(employee.dateOfJoining)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-6 text-right">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  Performance
                </div>
                <div className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
                  {formatScore(employee.performanceScore)}
                </div>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  Band
                </div>
                <div className="mt-0.5 text-lg font-semibold text-foreground">
                  {employee.compensationBand ?? "—"}
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-1 border-b border-border">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={cn(
              "border-b-2 px-3.5 py-2 text-xs font-medium transition-colors",
              tab === item.id
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <div>
                <CardTitle>Employment Details</CardTitle>
                <CardDescription>
                  Core HRIS attributes and reporting structure
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-sm">
              <div>
                <div className="text-xs text-muted-foreground">Department</div>
                <div className="mt-0.5 font-medium">{employee.department}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Designation</div>
                <div className="mt-0.5 font-medium">{employee.designation}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Reporting Manager</div>
                <div className="mt-0.5 font-medium">
                  {employee.managerId && employee.managerName ? (
                    <Link
                      href={`/app/employees/${employee.managerId}`}
                      className="text-primary hover:underline"
                    >
                      {employee.managerName}
                    </Link>
                  ) : (
                    "Executive / No manager"
                  )}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Work Location</div>
                <div className="mt-0.5 font-medium">{employee.location}</div>
              </div>
              {employee.exitDate && (
                <>
                  <div>
                    <div className="text-xs text-muted-foreground">Exit Date</div>
                    <div className="mt-0.5 font-medium">
                      {formatDate(employee.exitDate)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Exit Reason</div>
                    <div className="mt-0.5 font-medium">
                      {employee.exitReason ?? "—"}
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Skills</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-1.5">
                {employee.skills.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No skills recorded.</p>
                ) : (
                  employee.skills.map((skill) => (
                    <Badge key={skill} variant="neutral">
                      {skill}
                    </Badge>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Direct Reports ({directReports.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {directReports.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No direct reports.</p>
                ) : (
                  directReports.map((rep) => (
                    <Link
                      key={rep.id}
                      href={`/app/employees/${rep.id}`}
                      className="flex items-center justify-between rounded-md border border-border p-2 text-xs hover:bg-surface-subtle"
                    >
                      <div>
                        <div className="font-medium text-foreground">
                          {rep.fullName}
                        </div>
                        <div className="text-muted-foreground">{rep.designation}</div>
                      </div>
                      <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {tab === "performance" && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Performance &amp; Goals</CardTitle>
              <CardDescription>
                Current rating and active OKR alignment
              </CardDescription>
            </div>
            <Link href="/app/performance">
              <Button size="sm" variant="secondary">
                <Target className="h-3.5 w-3.5" />
                Open Performance module
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="rounded-lg border border-border bg-surface-subtle p-4">
              <div className="text-xs text-muted-foreground">Latest Review Score</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">
                {formatScore(employee.performanceScore)}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {employee.performanceScore === null
                  ? "Not yet rated in the current review cycle."
                  : "Calibrated on a 0–100 scale during the latest review cycle."}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {tab === "documents" && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Employee Documents</CardTitle>
              <CardDescription>
                Signed agreements, policies, and review artifacts
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {(employee.documents ?? []).length === 0 ? (
              <p className="text-xs text-muted-foreground">No documents uploaded.</p>
            ) : (
              (employee.documents ?? []).map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between rounded-md border border-border p-3 text-sm"
                >
                  <div className="flex items-center gap-2.5">
                    <FileText className="h-4 w-4 text-primary" />
                    <div>
                      <div className="font-medium text-foreground">{doc.title}</div>
                      <div className="text-xs text-muted-foreground">
                        {doc.category} · Uploaded {formatDate(doc.uploadedAt)} ·{" "}
                        {doc.sizeLabel}
                      </div>
                    </div>
                  </div>
                  <Badge variant="neutral">Verified</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {tab === "compensation" && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Compensation Summary</CardTitle>
              <CardDescription>
                Visible to HR and Admin roles only
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-sm">
            <div className="rounded-lg border border-border p-4">
              <div className="text-xs text-muted-foreground">Band</div>
              <div className="mt-1 text-lg font-semibold">
                {employee.compensationBand ?? "—"}
              </div>
            </div>
            <div className="rounded-lg border border-border p-4">
              <div className="text-xs text-muted-foreground">Annual Base (INR)</div>
              <div className="mt-1 text-lg font-semibold tabular-nums">
                {employee.baseSalaryInr
                  ? `₹${employee.baseSalaryInr.toLocaleString("en-IN")}`
                  : "—"}
              </div>
            </div>
            <div className="rounded-lg border border-border p-4">
              <div className="text-xs text-muted-foreground">Employment Type</div>
              <div className="mt-1 text-lg font-semibold">
                {employee.employmentType}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {tab === "timeline" && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Lifecycle Timeline</CardTitle>
              <CardDescription>
                Chronological history of profile and status changes
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {(employee.timeline ?? []).length === 0 ? (
              <p className="text-xs text-muted-foreground">No timeline events yet.</p>
            ) : (
              (employee.timeline ?? []).map((ev) => (
                <div
                  key={ev.id}
                  className="flex gap-3 border-l-2 border-primary/40 pl-4"
                >
                  <div>
                    <div className="text-sm font-medium text-foreground">
                      {ev.title}
                    </div>
                    <p className="text-xs text-muted-foreground">{ev.description}</p>
                    <div className="mt-1 text-[11px] text-muted-foreground">
                      {formatDate(ev.date)} · by {ev.actor}
                    </div>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {tab === "access" && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Linked Workspace Account</CardTitle>
              <CardDescription>
                Authentication and RBAC assignment in Users &amp; Access
              </CardDescription>
            </div>
            <Link href="/app/users">
              <Button size="sm" variant="secondary">
                <Shield className="h-3.5 w-3.5" />
                Manage in Users &amp; Access
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            {linkedAccount ? (
              <div className="flex items-center justify-between rounded-lg border border-border p-4 text-sm">
                <div className="flex items-center gap-3">
                  <UserCheck className="h-5 w-5 text-success" />
                  <div>
                    <div className="font-medium text-foreground">
                      {linkedAccount.email}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Role: {formatRoleLabel(linkedAccount.role)} ·{" "}
                      {linkedAccount.active ? "Active account" : "Deactivated"}
                    </div>
                  </div>
                </div>
                <Badge variant={linkedAccount.active ? "success" : "neutral"}>
                  {linkedAccount.active ? "Linked" : "Disabled"}
                </Badge>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                No workspace login is linked to this employee profile yet.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      <EmployeeFormModal
        open={editOpen}
        onOpenChange={setEditOpen}
        employee={employee}
        allEmployees={employees}
      />
    </div>
  );
}
