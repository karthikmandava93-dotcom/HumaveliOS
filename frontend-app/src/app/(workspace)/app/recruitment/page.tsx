"use client";

import * as React from "react";
import {
  Briefcase,
  ChevronRight,
  Download,
  ExternalLink,
  Kanban,
  Mail,
  MapPin,
  Pencil,
  Plus,
  Search,
  Table2,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { useCandidates } from "@/hooks/use-workspace-data";
import {
  useBulkImportCandidates,
  useDeleteCandidate,
  useMoveCandidateStage,
} from "@/hooks/use-recruitment-data";
import { CandidateFormModal } from "@/components/recruitment/candidate-form-modal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DEPARTMENTS,
  LOCATIONS,
  type Candidate,
  type CandidateStage,
} from "@/types/domain";
import { cn, formatDate, formatScore } from "@/lib/utils";

type ViewMode = "kanban" | "table";

const ACTIVE_STAGES: CandidateStage[] = [
  "Applied",
  "Screening",
  "Interview",
  "Offer",
  "Hired",
];

const ALL_STAGES: CandidateStage[] = [
  "Applied",
  "Screening",
  "Interview",
  "Offer",
  "Hired",
  "Rejected",
  "Withdrawn",
];

const STAGE_BADGE: Record<
  CandidateStage,
  "neutral" | "info" | "primary" | "warning" | "success" | "danger"
> = {
  Applied: "neutral",
  Screening: "info",
  Interview: "primary",
  Offer: "warning",
  Hired: "success",
  Rejected: "danger",
  Withdrawn: "neutral",
};

const NEXT_STAGE: Partial<Record<CandidateStage, CandidateStage>> = {
  Applied: "Screening",
  Screening: "Interview",
  Interview: "Offer",
  Offer: "Hired",
};

export default function RecruitmentPage() {
  const { data: candidates = [], isLoading } = useCandidates();
  const moveStage = useMoveCandidateStage();
  const deleteCandidate = useDeleteCandidate();
  const bulkImport = useBulkImportCandidates();

  const [viewMode, setViewMode] = React.useState<ViewMode>("kanban");
  const [search, setSearch] = React.useState("");
  const [deptFilter, setDeptFilter] = React.useState("all");
  const [locationFilter, setLocationFilter] = React.useState("all");
  const [stageFilter, setStageFilter] = React.useState("all");

  const [formOpen, setFormOpen] = React.useState(false);
  const [editingCandidate, setEditingCandidate] = React.useState<Candidate | null>(null);
  const [selectedCandidate, setSelectedCandidate] = React.useState<Candidate | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState<Candidate | null>(null);

  const fileInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const handler = () => {
      setEditingCandidate(null);
      setFormOpen(true);
    };
    window.addEventListener("humavelios:add-candidate", handler);
    return () => window.removeEventListener("humavelios:add-candidate", handler);
  }, []);

  const filteredCandidates = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return candidates.filter((c) => {
      if (deptFilter !== "all" && c.department !== deptFilter) return false;
      if (locationFilter !== "all" && c.location !== locationFilter) return false;
      if (stageFilter !== "all" && c.stage !== stageFilter) return false;
      if (!q) return true;
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.roleTitle.toLowerCase().includes(q) ||
        c.department.toLowerCase().includes(q)
      );
    });
  }, [candidates, search, deptFilter, locationFilter, stageFilter]);

  // Funnel KPIs
  const totalCount = candidates.length;
  const activePipeline = candidates.filter(
    (c) => !["Hired", "Rejected", "Withdrawn"].includes(c.stage)
  ).length;
  const interviewPlus = candidates.filter((c) =>
    ["Interview", "Offer", "Hired"].includes(c.stage)
  ).length;
  const hiredCount = candidates.filter((c) => c.stage === "Hired").length;
  const conversionRate =
    totalCount > 0 ? Math.round((hiredCount / totalCount) * 1000) / 10 : 0;

  const handleExportCsv = () => {
    const headers = [
      "Full Name",
      "Email",
      "Role",
      "Department",
      "Location",
      "Stage",
      "Source",
      "Score",
      "Applied At",
    ];
    const rows = filteredCandidates.map((c) => [
      c.fullName,
      c.email,
      c.roleTitle,
      c.department,
      c.location,
      c.stage,
      c.source,
      c.score ?? "",
      c.appliedAt,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `humavelios-candidates-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filteredCandidates.length} candidate(s) to CSV`);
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
        toast.error("CSV must include a header row and at least one candidate row.");
        return;
      }
      const today = new Date().toISOString().slice(0, 10);
      const incoming: Candidate[] = lines.slice(1).map((line, idx) => {
        const cols = line.split(",").map((c) => c.replace(/^"|"$/g, "").trim());
        const fullName = cols[0] || `Imported Candidate ${idx + 1}`;
        return {
          id: `cand-csv-${Date.now()}-${idx}`,
          fullName,
          email:
            cols[1] ||
            `${fullName.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`,
          roleTitle: cols[2] || "Frontend Engineer",
          department: cols[3] || "Engineering",
          location: cols[4] || "Bengaluru",
          stage: "Applied",
          source: "Careers Page",
          appliedAt: today,
          updatedAt: today,
          resumeUrl: null,
          score: null,
          notes: "Imported via CSV.",
        };
      });
      await bulkImport.mutateAsync(incoming);
    } finally {
      event.target.value = "";
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Recruitment &amp; ATS
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track applicants from sourcing to offer with stage-gate rubric scores.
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
              setEditingCandidate(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Add candidate
          </Button>
        </div>
      </div>

      {/* Funnel KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Total Applicants</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums">
              {totalCount}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Active Pipeline</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums text-primary">
              {activePipeline}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Interview → Hired</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums">
              {interviewPlus}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Hire Conversion</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums text-success">
              {conversionRate}%
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters & View Switcher */}
      <Card>
        <CardContent className="p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative min-w-[210px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search candidate, email, or role..."
                  className="w-full rounded-md border border-border bg-surface pl-9 pr-3 py-2 text-sm text-foreground"
                />
              </div>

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
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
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

              {viewMode === "table" && (
                <select
                  value={stageFilter}
                  onChange={(e) => setStageFilter(e.target.value)}
                  aria-label="Filter by stage"
                  className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
                >
                  <option value="all">All stages</option>
                  {ALL_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="inline-flex rounded-md border border-border bg-surface p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("kanban")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors",
                  viewMode === "kanban"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Kanban className="h-3.5 w-3.5" />
                Kanban
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors",
                  viewMode === "table"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Table2 className="h-3.5 w-3.5" />
                Table
              </button>
            </div>
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-64 w-full" />
              ))}
            </div>
          ) : filteredCandidates.length === 0 ? (
            <EmptyState
              icon={Briefcase}
              title="No candidates match these filters"
              description="Clear your search or filters to view the full pipeline."
              actionLabel="Reset filters"
              onAction={() => {
                setSearch("");
                setDeptFilter("all");
                setLocationFilter("all");
                setStageFilter("all");
              }}
            />
          ) : viewMode === "kanban" ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3 xl:grid-cols-5">
              {ACTIVE_STAGES.map((stage) => {
                const stageItems = filteredCandidates.filter(
                  (c) => c.stage === stage
                );
                return (
                  <div
                    key={stage}
                    className="flex flex-col rounded-lg border border-border bg-surface-subtle/60 p-2.5"
                  >
                    <div className="mb-2.5 flex items-center justify-between px-1">
                      <span className="text-xs font-semibold text-foreground">
                        {stage}
                      </span>
                      <Badge variant={STAGE_BADGE[stage]}>{stageItems.length}</Badge>
                    </div>

                    <div className="space-y-2 max-h-[540px] overflow-y-auto pr-0.5">
                      {stageItems.length === 0 ? (
                        <div className="rounded-md border border-dashed border-border p-3 text-center text-[11px] text-muted-foreground">
                          No candidates
                        </div>
                      ) : (
                        stageItems.map((cand) => {
                          const next = NEXT_STAGE[cand.stage];
                          return (
                            <div
                              key={cand.id}
                              onClick={() => setSelectedCandidate(cand)}
                              className="cursor-pointer rounded-md border border-border bg-surface p-3 shadow-xs hover:border-border-strong transition-colors"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="text-xs font-semibold text-foreground leading-snug">
                                  {cand.fullName}
                                </div>
                                {cand.score !== null && (
                                  <span className="shrink-0 rounded bg-primary-soft px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-primary">
                                    {cand.score}
                                  </span>
                                )}
                              </div>
                              <div className="mt-1 text-[11px] text-muted-foreground truncate">
                                {cand.roleTitle}
                              </div>
                              <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
                                <span>{cand.location}</span>
                                <span>{cand.source}</span>
                              </div>
                              {next && (
                                <div
                                  className="mt-2.5 border-t border-border pt-2"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      moveStage.mutate({ id: cand.id, stage: next })
                                    }
                                    className="inline-flex w-full items-center justify-center gap-1 rounded bg-surface-subtle px-2 py-1 text-[11px] font-medium text-foreground hover:bg-primary-soft hover:text-primary transition-colors"
                                  >
                                    Move to {next}
                                    <ChevronRight className="h-3 w-3" />
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-surface-subtle text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5">Candidate</th>
                    <th className="px-3 py-2.5">Role &amp; Dept</th>
                    <th className="px-3 py-2.5">Location</th>
                    <th className="px-3 py-2.5">Stage</th>
                    <th className="px-3 py-2.5">Score</th>
                    <th className="px-3 py-2.5">Applied</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredCandidates.map((cand) => (
                    <tr
                      key={cand.id}
                      className="hover:bg-surface-subtle/60 transition-colors"
                    >
                      <td className="px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => setSelectedCandidate(cand)}
                          className="font-medium text-foreground hover:text-primary hover:underline text-left"
                        >
                          {cand.fullName}
                        </button>
                        <div className="text-xs text-muted-foreground">
                          {cand.email}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="text-sm text-foreground">{cand.roleTitle}</div>
                        <div className="text-xs text-muted-foreground">
                          {cand.department} · {cand.source}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">{cand.location}</td>
                      <td className="px-3 py-2.5">
                        <select
                          value={cand.stage}
                          aria-label={`Stage for ${cand.fullName}`}
                          onChange={(e) =>
                            moveStage.mutate({
                              id: cand.id,
                              stage: e.target.value as CandidateStage,
                            })
                          }
                          className="rounded border border-border bg-surface px-2 py-1 text-xs text-foreground"
                        >
                          {ALL_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2.5 tabular-nums font-medium">
                        {formatScore(cand.score)}
                      </td>
                      <td className="px-3 py-2.5 tabular-nums text-xs text-muted-foreground">
                        {formatDate(cand.appliedAt)}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Edit ${cand.fullName}`}
                            onClick={() => {
                              setEditingCandidate(cand);
                              setFormOpen(true);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Delete ${cand.fullName}`}
                            onClick={() => setConfirmDelete(cand)}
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
          )}
        </CardContent>
      </Card>

      {/* Candidate Detail Modal */}
      <Dialog
        open={Boolean(selectedCandidate)}
        onOpenChange={(open) => {
          if (!open) setSelectedCandidate(null);
        }}
        title={selectedCandidate?.fullName ?? ""}
        description={
          selectedCandidate
            ? `${selectedCandidate.roleTitle} · ${selectedCandidate.department}`
            : undefined
        }
        maxWidthClassName="max-w-lg"
      >
        {selectedCandidate && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={STAGE_BADGE[selectedCandidate.stage]}>
                {selectedCandidate.stage}
              </Badge>
              <Badge variant="neutral">{selectedCandidate.source}</Badge>
              <Badge variant="primary">
                Score: {formatScore(selectedCandidate.score)}
              </Badge>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5" />
                {selectedCandidate.email}
              </div>
              <div className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" />
                {selectedCandidate.location}
              </div>
            </div>

            <div className="rounded-lg border border-border bg-surface-subtle p-3">
              <div className="text-xs font-medium text-foreground">
                Evaluator Notes
              </div>
              <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                {selectedCandidate.notes || "No notes recorded yet."}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
              {selectedCandidate.resumeUrl ? (
                <a
                  href={selectedCandidate.resumeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  Open Resume
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : (
                <span className="text-xs text-muted-foreground">
                  No resume link attached
                </span>
              )}

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const target = selectedCandidate;
                    setSelectedCandidate(null);
                    setEditingCandidate(target);
                    setFormOpen(true);
                  }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    const target = selectedCandidate;
                    setSelectedCandidate(null);
                    setConfirmDelete(target);
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </Button>
              </div>
            </div>
          </div>
        )}
      </Dialog>

      <CandidateFormModal
        open={formOpen}
        onOpenChange={setFormOpen}
        candidate={editingCandidate}
      />

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null);
        }}
        title="Remove candidate?"
        description={`Remove ${confirmDelete?.fullName ?? ""} from the ATS pipeline. You can undo immediately from the toast notification.`}
        confirmLabel="Remove"
        variant="danger"
        loading={deleteCandidate.isPending}
        onConfirm={async () => {
          if (!confirmDelete) return;
          await deleteCandidate.mutateAsync(confirmDelete.id);
          setConfirmDelete(null);
        }}
      />
    </div>
  );
}
