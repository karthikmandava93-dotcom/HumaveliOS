"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowUpDown,
  Columns3,
  Download,
  GitFork,
  LayoutGrid,
  Pencil,
  Plus,
  Search,
  Table2,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmployeeFormModal } from "@/components/employees/employee-form-modal";
import { OrgChart } from "@/components/employees/org-chart";
import {
  useBulkImportEmployees,
  useDeleteEmployees,
  useEmployees,
} from "@/hooks/use-workspace-data";
import {
  DEPARTMENTS,
  LOCATIONS,
  type Employee,
  type EmployeeStatus,
} from "@/types/domain";
import { cn, formatDate, formatScore } from "@/lib/utils";

type ViewMode = "table" | "grid" | "org";
type SavedView = "all" | "active" | "onboarding" | "engineering" | "exited";
type SortField = "fullName" | "department" | "location" | "status" | "dateOfJoining" | "performanceScore";
type ColumnKey = "department" | "location" | "status" | "dateOfJoining" | "performanceScore";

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

const COLUMN_LABELS: Record<ColumnKey, string> = {
  department: "Department",
  location: "Location",
  status: "Status",
  dateOfJoining: "Joined",
  performanceScore: "Score",
};

export default function EmployeesPage() {
  const { data: employees = [], isLoading } = useEmployees();
  const deleteEmployees = useDeleteEmployees();
  const bulkImport = useBulkImportEmployees();

  const [viewMode, setViewMode] = React.useState<ViewMode>("table");
  const [savedView, setSavedView] = React.useState<SavedView>("all");
  const [search, setSearch] = React.useState("");
  const [deptFilter, setDeptFilter] = React.useState("all");
  const [locationFilter, setLocationFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");

  const [sortField, setSortField] = React.useState<SortField>("fullName");
  const [sortDir, setSortDir] = React.useState<"asc" | "desc">("asc");
  const [pageIndex, setPageIndex] = React.useState(0);
  const pageSize = 10;

  const [visibleCols, setVisibleCols] = React.useState<Record<ColumnKey, boolean>>({
    department: true,
    location: true,
    status: true,
    dateOfJoining: true,
    performanceScore: true,
  });
  const [colMenuOpen, setColMenuOpen] = React.useState(false);
  const [selectedIds, setSelectedIds] = React.useState<Record<string, boolean>>({});

  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingEmployee, setEditingEmployee] = React.useState<Employee | null>(null);
  const [confirmDeleteIds, setConfirmDeleteIds] = React.useState<string[] | null>(null);

  const fileInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const handler = () => {
      setEditingEmployee(null);
      setModalOpen(true);
    };
    window.addEventListener("humavelios:add-employee", handler);
    return () => window.removeEventListener("humavelios:add-employee", handler);
  }, []);

  const applySavedView = (view: SavedView) => {
    setSavedView(view);
    setPageIndex(0);
    setDeptFilter(view === "engineering" ? "Engineering" : "all");
    setLocationFilter("all");
    if (view === "active") setStatusFilter("Active");
    else if (view === "onboarding") setStatusFilter("Onboarding");
    else if (view === "exited") setStatusFilter("Exited");
    else setStatusFilter("all");
  };

  const filteredEmployees = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((emp) => {
      if (deptFilter !== "all" && emp.department !== deptFilter) return false;
      if (locationFilter !== "all" && emp.location !== locationFilter) return false;
      if (statusFilter !== "all" && emp.status !== statusFilter) return false;
      if (!q) return true;
      return (
        emp.fullName.toLowerCase().includes(q) ||
        emp.email.toLowerCase().includes(q) ||
        emp.employeeCode.toLowerCase().includes(q) ||
        emp.designation.toLowerCase().includes(q) ||
        emp.department.toLowerCase().includes(q)
      );
    });
  }, [employees, search, deptFilter, locationFilter, statusFilter]);

  const sortedEmployees = React.useMemo(() => {
    const copy = [...filteredEmployees];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortField === "performanceScore") {
        cmp = (a.performanceScore ?? -1) - (b.performanceScore ?? -1);
      } else {
        cmp = String(a[sortField]).localeCompare(String(b[sortField]));
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [filteredEmployees, sortField, sortDir]);

  const pageCount = Math.max(1, Math.ceil(sortedEmployees.length / pageSize));
  const safePageIndex = Math.min(pageIndex, pageCount - 1);
  const pagedEmployees = React.useMemo(() => {
    const start = safePageIndex * pageSize;
    return sortedEmployees.slice(start, start + pageSize);
  }, [sortedEmployees, safePageIndex]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("asc");
    }
  };

  const checkedIds = React.useMemo(
    () => Object.keys(selectedIds).filter((id) => selectedIds[id]),
    [selectedIds]
  );

  const toggleSelectAll = (checked: boolean) => {
    if (!checked) {
      setSelectedIds({});
      return;
    }
    const next: Record<string, boolean> = {};
    filteredEmployees.forEach((e) => {
      next[e.id] = true;
    });
    setSelectedIds(next);
  };

  const handleExportCsv = () => {
    const headers = [
      "Code",
      "Full Name",
      "Email",
      "Department",
      "Designation",
      "Type",
      "Location",
      "Status",
      "Date of Joining",
      "Performance Score",
    ];
    const rows = filteredEmployees.map((e) => [
      e.employeeCode,
      e.fullName,
      e.email,
      e.department,
      e.designation,
      e.employmentType,
      e.location,
      e.status,
      e.dateOfJoining,
      e.performanceScore ?? "",
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `humavelios-employees-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filteredEmployees.length} employee(s) to CSV`);
  };

  const handleImportCsv = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) {
        toast.error("CSV must include a header row and at least one employee row.");
        return;
      }
      const imported: Employee[] = lines.slice(1).map((line, idx) => {
        const cols = line.split(",").map((c) => c.replace(/^"|"$/g, "").trim());
        const fullName = cols[1] || `Imported Employee ${idx + 1}`;
        return {
          id: `emp-csv-${Date.now()}-${idx}`,
          employeeCode: cols[0] || `EMP-${2000 + idx}`,
          fullName,
          email:
            cols[2] ||
            `${fullName.toLowerCase().replace(/[^a-z]+/g, ".")}@humavelios.cv`,
          department: cols[3] || "Engineering",
          designation: cols[4] || "Frontend Engineer",
          employmentType: "Full-Time",
          location: cols[6] || "Bengaluru",
          managerId: null,
          managerName: null,
          status: "Onboarding",
          dateOfJoining: cols[8] || new Date().toISOString().slice(0, 10),
          exitDate: null,
          exitReason: null,
          performanceScore: null,
          compensationBand: "L4",
          baseSalaryInr: null,
          skills: [],
          documents: [],
          timeline: [],
        };
      });
      await bulkImport.mutateAsync(imported);
    } finally {
      event.target.value = "";
    }
  };

  const activeCount = employees.filter((e) => e.status === "Active").length;
  const onboardingCount = employees.filter((e) => e.status === "Onboarding").length;
  const exitedCount = employees.filter((e) => e.status === "Exited").length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Employees 360
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {employees.length} total records · {activeCount} active · {onboardingCount}{" "}
            onboarding · {exitedCount} exited
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            onChange={handleImportCsv}
            className="hidden"
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" />
            Import CSV
          </Button>
          <Button variant="secondary" size="sm" onClick={handleExportCsv}>
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setEditingEmployee(null);
              setModalOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Add employee
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["all", "All employees"],
              ["active", "Active"],
              ["onboarding", "Onboarding"],
              ["engineering", "Engineering"],
              ["exited", "Exited"],
            ] as Array<[SavedView, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => applySavedView(id)}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                savedView === id
                  ? "bg-primary-soft text-primary"
                  : "bg-surface text-muted-foreground border border-border hover:bg-surface-subtle hover:text-foreground"
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="inline-flex rounded-md border border-border bg-surface p-0.5">
          {(
            [
              ["table", "Table", Table2],
              ["grid", "Grid", LayoutGrid],
              ["org", "Org Chart", GitFork],
            ] as const
          ).map(([mode, label, Icon]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setViewMode(mode)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors",
                viewMode === mode
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      <Card>
        <CardContent className="p-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPageIndex(0);
                }}
                placeholder="Search by name, email, code, or role..."
                className="w-full rounded-md border border-border bg-surface pl-9 pr-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>

            <select
              value={deptFilter}
              onChange={(e) => {
                setDeptFilter(e.target.value);
                setPageIndex(0);
              }}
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
              value={locationFilter}
              onChange={(e) => {
                setLocationFilter(e.target.value);
                setPageIndex(0);
              }}
              aria-label="Filter by location"
              className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
            >
              <option value="all">All locations</option>
              {LOCATIONS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPageIndex(0);
              }}
              aria-label="Filter by status"
              className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
            >
              <option value="all">All statuses</option>
              <option value="Onboarding">Onboarding</option>
              <option value="Active">Active</option>
              <option value="On Leave">On Leave</option>
              <option value="Offboarding">Offboarding</option>
              <option value="Exited">Exited</option>
            </select>

            {viewMode === "table" && (
              <div className="relative">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setColMenuOpen((prev) => !prev)}
                >
                  <Columns3 className="h-3.5 w-3.5" />
                  Columns
                </Button>
                {colMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-44 rounded-lg border border-border bg-surface-elevated p-2 shadow-md z-30">
                    {(Object.keys(COLUMN_LABELS) as ColumnKey[]).map((key) => (
                      <label
                        key={key}
                        className="flex items-center gap-2 rounded px-2 py-1 text-xs text-foreground hover:bg-surface-subtle cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={visibleCols[key]}
                          onChange={(e) =>
                            setVisibleCols((prev) => ({
                              ...prev,
                              [key]: e.target.checked,
                            }))
                          }
                          className="accent-primary"
                        />
                        <span>{COLUMN_LABELS[key]}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {checkedIds.length > 0 && (
            <div className="flex items-center justify-between rounded-md border border-primary/30 bg-primary-soft px-3 py-2 text-xs">
              <span className="font-medium text-primary">
                {checkedIds.length} employee(s) selected
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedIds({})}
                >
                  Clear
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setConfirmDeleteIds(checkedIds)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete selected
                </Button>
              </div>
            </div>
          )}

          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, idx) => (
                <Skeleton key={idx} className="h-12 w-full" />
              ))}
            </div>
          ) : filteredEmployees.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No employees match these filters"
              description="Try clearing your search or switching back to All employees."
              actionLabel="Reset filters"
              onAction={() => {
                setSearch("");
                applySavedView("all");
              }}
            />
          ) : viewMode === "org" ? (
            <OrgChart employees={filteredEmployees} />
          ) : viewMode === "grid" ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredEmployees.map((emp) => (
                <div
                  key={emp.id}
                  className="rounded-lg border border-border bg-surface p-4 shadow-xs hover:border-border-strong transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/app/employees/${emp.id}`}
                      className="text-sm font-semibold text-foreground hover:text-primary hover:underline"
                    >
                      {emp.fullName}
                    </Link>
                    <Badge variant={STATUS_BADGE[emp.status]}>{emp.status}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {emp.designation} · {emp.department}
                  </p>
                  <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground border-t border-border pt-3">
                    <span>{emp.location}</span>
                    <span className="tabular-nums">
                      Score: {formatScore(emp.performanceScore)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto rounded-md border border-border">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-surface-subtle text-xs font-medium text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2.5 w-10">
                        <input
                          type="checkbox"
                          aria-label="Select all employees"
                          checked={
                            filteredEmployees.length > 0 &&
                            checkedIds.length === filteredEmployees.length
                          }
                          onChange={(e) => toggleSelectAll(e.target.checked)}
                          className="h-4 w-4 rounded border-border accent-primary"
                        />
                      </th>
                      <th className="px-3 py-2.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => toggleSort("fullName")}
                          className="inline-flex items-center gap-1 hover:text-foreground"
                        >
                          Employee
                          <ArrowUpDown className="h-3 w-3 opacity-60" />
                        </button>
                      </th>
                      {visibleCols.department && (
                        <th className="px-3 py-2.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => toggleSort("department")}
                            className="inline-flex items-center gap-1 hover:text-foreground"
                          >
                            Department
                            <ArrowUpDown className="h-3 w-3 opacity-60" />
                          </button>
                        </th>
                      )}
                      {visibleCols.location && (
                        <th className="px-3 py-2.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => toggleSort("location")}
                            className="inline-flex items-center gap-1 hover:text-foreground"
                          >
                            Location
                            <ArrowUpDown className="h-3 w-3 opacity-60" />
                          </button>
                        </th>
                      )}
                      {visibleCols.status && (
                        <th className="px-3 py-2.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => toggleSort("status")}
                            className="inline-flex items-center gap-1 hover:text-foreground"
                          >
                            Status
                            <ArrowUpDown className="h-3 w-3 opacity-60" />
                          </button>
                        </th>
                      )}
                      {visibleCols.dateOfJoining && (
                        <th className="px-3 py-2.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => toggleSort("dateOfJoining")}
                            className="inline-flex items-center gap-1 hover:text-foreground"
                          >
                            Joined
                            <ArrowUpDown className="h-3 w-3 opacity-60" />
                          </button>
                        </th>
                      )}
                      {visibleCols.performanceScore && (
                        <th className="px-3 py-2.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => toggleSort("performanceScore")}
                            className="inline-flex items-center gap-1 hover:text-foreground"
                          >
                            Score
                            <ArrowUpDown className="h-3 w-3 opacity-60" />
                          </button>
                        </th>
                      )}
                      <th className="px-3 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {pagedEmployees.map((emp) => (
                      <tr
                        key={emp.id}
                        className="hover:bg-surface-subtle/60 transition-colors"
                      >
                        <td className="px-3 py-2.5 align-middle">
                          <input
                            type="checkbox"
                            aria-label={`Select ${emp.fullName}`}
                            checked={Boolean(selectedIds[emp.id])}
                            onChange={(e) =>
                              setSelectedIds((prev) => ({
                                ...prev,
                                [emp.id]: e.target.checked,
                              }))
                            }
                            className="h-4 w-4 rounded border-border accent-primary"
                          />
                        </td>
                        <td className="px-3 py-2.5 align-middle min-w-[180px]">
                          <Link
                            href={`/app/employees/${emp.id}`}
                            className="font-medium text-foreground hover:text-primary hover:underline"
                          >
                            {emp.fullName}
                          </Link>
                          <div className="text-xs text-muted-foreground">
                            {emp.employeeCode} · {emp.email}
                          </div>
                        </td>
                        {visibleCols.department && (
                          <td className="px-3 py-2.5 align-middle">
                            <div className="text-sm text-foreground">{emp.department}</div>
                            <div className="text-xs text-muted-foreground">
                              {emp.designation}
                            </div>
                          </td>
                        )}
                        {visibleCols.location && (
                          <td className="px-3 py-2.5 align-middle">{emp.location}</td>
                        )}
                        {visibleCols.status && (
                          <td className="px-3 py-2.5 align-middle">
                            <Badge variant={STATUS_BADGE[emp.status]}>{emp.status}</Badge>
                          </td>
                        )}
                        {visibleCols.dateOfJoining && (
                          <td className="px-3 py-2.5 align-middle tabular-nums text-muted-foreground">
                            {formatDate(emp.dateOfJoining)}
                          </td>
                        )}
                        {visibleCols.performanceScore && (
                          <td className="px-3 py-2.5 align-middle tabular-nums font-medium">
                            {formatScore(emp.performanceScore)}
                          </td>
                        )}
                        <td className="px-3 py-2.5 align-middle">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Edit ${emp.fullName}`}
                              onClick={() => {
                                setEditingEmployee(emp);
                                setModalOpen(true);
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Delete ${emp.fullName}`}
                              onClick={() => setConfirmDeleteIds([emp.id])}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-danger" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Page {safePageIndex + 1} of {pageCount} ({sortedEmployees.length} records)
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                    disabled={safePageIndex === 0}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setPageIndex((p) => Math.min(pageCount - 1, p + 1))}
                    disabled={safePageIndex >= pageCount - 1}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <EmployeeFormModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        employee={editingEmployee}
        allEmployees={employees}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteIds)}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteIds(null);
        }}
        title="Delete employee record(s)?"
        description={`This will remove ${confirmDeleteIds?.length ?? 0} employee record(s) from Employees 360. You can immediately undo from the toast notification.`}
        confirmLabel="Delete"
        variant="danger"
        loading={deleteEmployees.isPending}
        onConfirm={async () => {
          if (!confirmDeleteIds) return;
          await deleteEmployees.mutateAsync(confirmDeleteIds);
          setSelectedIds({});
          setConfirmDeleteIds(null);
        }}
      />
    </div>
  );
}
