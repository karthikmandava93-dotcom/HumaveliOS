"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";

export type FrictionActionStatus = "open" | "in_progress" | "resolved";

export interface FrictionAction {
  status: FrictionActionStatus;
  owner: string | null;
  due_date: string | null;
  notes: string | null;
  updated_by: string | null;
  updated_at: string | null;
}

export interface FrictionFinding {
  id: string;
  category: "onboarding_delay" | "recruitment_bottleneck" | "performance_followup" | string;
  severity: "Critical" | "High" | "Needs Review" | string;
  title: string;
  description: string;
  evidence: string;
  recommended_action: string;
  source_record_type: string;
  source_record_id: number;
  subject_name: string;
  department: string | null;
  relevant_dates: Record<string, string | null>;
  elapsed_days: number;
  rule: string;
  action?: FrictionAction;
}

export interface PeopleFrictionResponse {
  generated_at: string;
  thresholds: {
    recruitment_stale_days: number;
    goal_stale_days: number;
  };
  summary: {
    total_findings: number;
    critical_findings: number;
    high_priority: number;
    needs_review: number;
    by_category: {
      onboarding_delay: number;
      recruitment_bottleneck: number;
      performance_followup: number;
    };
    by_status?: {
      open: number;
      in_progress: number;
      resolved: number;
    };
  };
  findings: FrictionFinding[];
}

interface ActionDraft {
  status: FrictionActionStatus;
  owner: string;
  due_date: string;
  notes: string;
}

interface PeopleFrictionRadarProps {
  apiBaseUrl?: string;
  authToken?: string | null;
  userRole?: string | null;
}

const DEFAULT_ACTION: FrictionAction = {
  status: "open",
  owner: null,
  due_date: null,
  notes: null,
  updated_by: null,
  updated_at: null,
};

function resolveApiBase(explicit?: string): string {
  if (explicit && explicit.trim()) return explicit.trim().replace(/\/+$/, "");
  const envUrl = process.env.NEXT_PUBLIC_API_BASE_URL || process.env.NEXT_PUBLIC_API_URL || "";
  if (envUrl.trim()) return envUrl.trim().replace(/\/+$/, "");
  if (typeof window !== "undefined" && window.location.hostname === "localhost") {
    return "http://127.0.0.1:8000";
  }
  return "https://peopleos-7c5b.onrender.com";
}

function resolveToken(explicit?: string | null): string | null {
  if (explicit) return explicit;
  if (typeof window === "undefined") return null;
  for (const key of ["peopleos_access_token", "humavelios_token", "peopleos_token", "access_token", "token"]) {
    const val = window.localStorage.getItem(key);
    if (val && val.trim()) return val.trim();
  }
  return null;
}

function categoryLabel(cat: string): string {
  switch (cat) {
    case "onboarding_delay":
      return "Onboarding Delays";
    case "recruitment_bottleneck":
      return "Recruitment Bottlenecks";
    case "performance_followup":
      return "Performance Follow-ups";
    default:
      return cat;
  }
}

function statusLabel(status: string): string {
  switch (status) {
    case "in_progress":
      return "In Progress";
    case "resolved":
      return "Resolved";
    default:
      return "Open";
  }
}

function toDraft(action?: FrictionAction): ActionDraft {
  const a = action ?? DEFAULT_ACTION;
  return {
    status: (a.status || "open") as FrictionActionStatus,
    owner: a.owner ?? "",
    due_date: a.due_date ?? "",
    notes: a.notes ?? "",
  };
}

function isDraftDirty(draft: ActionDraft, saved?: FrictionAction): boolean {
  const base = toDraft(saved);
  return (
    draft.status !== base.status ||
    draft.owner.trim() !== base.owner.trim() ||
    draft.due_date.trim() !== base.due_date.trim() ||
    draft.notes.trim() !== base.notes.trim()
  );
}

export default function PeopleFrictionRadar({
  apiBaseUrl,
  authToken,
  userRole,
}: PeopleFrictionRadarProps) {
  const [data, setData] = useState<PeopleFrictionResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [severityFilter, setSeverityFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const [drafts, setDrafts] = useState<Record<string, ActionDraft>>({});
  const [savingIds, setSavingIds] = useState<Record<string, boolean>>({});
  const [saveMessages, setSaveMessages] = useState<Record<string, { type: "ok" | "err"; text: string }>>({});

  const isAuthorized = !userRole || userRole === "admin" || userRole === "hr";

  const fetchRadar = useCallback(async () => {
    if (!isAuthorized) {
      setLoading(false);
      setError("Access to People Friction Radar is restricted to Administrator and HR roles.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const base = resolveApiBase(apiBaseUrl);
      const token = resolveToken(authToken);
      const headers: Record<string, string> = {
        Accept: "application/json",
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const res = await fetch(`${base}/people-friction`, {
        method: "GET",
        headers,
      });

      if (res.status === 401) {
        setError("Session expired or unauthenticated. Please sign in again to load radar findings.");
        setLoading(false);
        return;
      }

      if (res.status === 403) {
        setError("Your role does not have access to organization-wide People Friction Radar findings.");
        setLoading(false);
        return;
      }

      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Request failed with status ${res.status}`);
      }

      const json: PeopleFrictionResponse = await res.json();
      setData(json);

      const nextDrafts: Record<string, ActionDraft> = {};
      for (const f of json.findings ?? []) {
        nextDrafts[f.id] = toDraft(f.action);
      }
      setDrafts(nextDrafts);
      setSaveMessages({});
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load People Friction Radar.");
    } finally {
      setLoading(false);
    }
  }, [apiBaseUrl, authToken, isAuthorized]);

  useEffect(() => {
    fetchRadar();
  }, [fetchRadar]);

  const updateDraft = (findingId: string, patch: Partial<ActionDraft>, fallback?: FrictionAction) => {
    setDrafts((prev) => ({
      ...prev,
      [findingId]: {
        ...(prev[findingId] ?? toDraft(fallback)),
        ...patch,
      },
    }));
    setSaveMessages((prev) => {
      if (!prev[findingId]) return prev;
      const copy = { ...prev };
      delete copy[findingId];
      return copy;
    });
  };

  const handleSaveAction = async (finding: FrictionFinding) => {
    const draft = drafts[finding.id] ?? toDraft(finding.action);
    setSavingIds((prev) => ({ ...prev, [finding.id]: true }));
    setSaveMessages((prev) => {
      const copy = { ...prev };
      delete copy[finding.id];
      return copy;
    });

    try {
      const base = resolveApiBase(apiBaseUrl);
      const token = resolveToken(authToken);
      const headers: Record<string, string> = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const res = await fetch(`${base}/people-friction/actions/${encodeURIComponent(finding.id)}`, {
        method: "PUT",
        headers,
        body: JSON.stringify({
          status: draft.status,
          owner: draft.owner.trim() || null,
          due_date: draft.due_date.trim() || null,
          notes: draft.notes.trim() || null,
        }),
      });

      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Failed to save action (${res.status})`);
      }

      const saved: FrictionAction = await res.json();

      setData((prev) => {
        if (!prev) return prev;
        const updatedFindings = prev.findings.map((item) =>
          item.id === finding.id ? { ...item, action: saved } : item
        );
        const byStatus = {
          open: updatedFindings.filter((f) => (f.action?.status ?? "open") === "open").length,
          in_progress: updatedFindings.filter((f) => f.action?.status === "in_progress").length,
          resolved: updatedFindings.filter((f) => f.action?.status === "resolved").length,
        };
        return {
          ...prev,
          findings: updatedFindings,
          summary: {
            ...prev.summary,
            by_status: byStatus,
          },
        };
      });

      setDrafts((prev) => ({
        ...prev,
        [finding.id]: toDraft(saved),
      }));

      setSaveMessages((prev) => ({
        ...prev,
        [finding.id]: { type: "ok", text: "Saved" },
      }));
    } catch (err: unknown) {
      setSaveMessages((prev) => ({
        ...prev,
        [finding.id]: {
          type: "err",
          text: err instanceof Error ? err.message : "Failed to save action",
        },
      }));
    } finally {
      setSavingIds((prev) => ({ ...prev, [finding.id]: false }));
    }
  };

  const statusCounts = useMemo(() => {
    const list = data?.findings ?? [];
    if (data?.summary?.by_status) return data.summary.by_status;
    return {
      open: list.filter((f) => (f.action?.status ?? "open") === "open").length,
      in_progress: list.filter((f) => f.action?.status === "in_progress").length,
      resolved: list.filter((f) => f.action?.status === "resolved").length,
    };
  }, [data]);

  const filteredFindings = useMemo(() => {
    const list = data?.findings ?? [];
    return list.filter((item) => {
      if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
      if (severityFilter !== "all" && item.severity !== severityFilter) return false;
      const itemStatus = item.action?.status ?? "open";
      if (statusFilter !== "all" && itemStatus !== statusFilter) return false;
      return true;
    });
  }, [data, categoryFilter, severityFilter, statusFilter]);

  const summary = data?.summary ?? {
    total_findings: 0,
    critical_findings: 0,
    high_priority: 0,
    needs_review: 0,
    by_category: {
      onboarding_delay: 0,
      recruitment_bottleneck: 0,
      performance_followup: 0,
    },
  };

  return (
    <section className="panel" aria-label="People Friction Radar">
      <div className="panel-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
        <div>
          <h2>People Friction Radar</h2>
          <p className="muted">
            Evidence-backed operational signals across onboarding, recruitment pipelines, and performance follow-ups.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={fetchRadar}
          disabled={loading}
        >
          {loading ? "Refreshing..." : "Refresh Radar"}
        </button>
      </div>

      <div className="stats-grid" style={{ marginTop: "16px", marginBottom: "16px" }}>
        <div className="stat-card">
          <div className="stat-label">Total Findings</div>
          <div className="stat-value">{summary.total_findings}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Critical Findings</div>
          <div className="stat-value">{summary.critical_findings}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Open / In Progress</div>
          <div className="stat-value">
            {statusCounts.open} / {statusCounts.in_progress}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Resolved</div>
          <div className="stat-value">{statusCounts.resolved}</div>
        </div>
      </div>

      <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", marginBottom: "16px", alignItems: "center" }}>
        <label style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <span>Category:</span>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="input"
          >
            <option value="all">All ({summary.total_findings})</option>
            <option value="onboarding_delay">Onboarding Delays ({summary.by_category.onboarding_delay})</option>
            <option value="recruitment_bottleneck">Recruitment Bottlenecks ({summary.by_category.recruitment_bottleneck})</option>
            <option value="performance_followup">Performance Follow-ups ({summary.by_category.performance_followup})</option>
          </select>
        </label>

        <label style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <span>Severity:</span>
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="input"
          >
            <option value="all">All Severities</option>
            <option value="Critical">Critical ({summary.critical_findings})</option>
            <option value="High">High ({summary.high_priority})</option>
            <option value="Needs Review">Needs Review ({summary.needs_review})</option>
          </select>
        </label>

        <label style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <span>Action Status:</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="input"
          >
            <option value="all">All Statuses</option>
            <option value="open">Open ({statusCounts.open})</option>
            <option value="in_progress">In Progress ({statusCounts.in_progress})</option>
            <option value="resolved">Resolved ({statusCounts.resolved})</option>
          </select>
        </label>

        {data?.generated_at && (
          <span className="muted" style={{ marginLeft: "auto", fontSize: "0.85rem" }}>
            Last evaluated: {new Date(data.generated_at).toLocaleString()}
          </span>
        )}
      </div>

      {loading && (
        <div className="muted" style={{ padding: "24px 0" }}>
          Evaluating live onboarding, recruitment, and goal records...
        </div>
      )}

      {!loading && error && (
        <div className="panel" style={{ padding: "16px", border: "1px solid currentColor" }}>
          <strong>Unable to load People Friction Radar:</strong> {error}
        </div>
      )}

      {!loading && !error && filteredFindings.length === 0 && (
        <div className="muted" style={{ padding: "24px 0" }}>
          No friction findings match the current filter criteria. Active onboarding tasks, recruitment stages, and performance goals are within expected thresholds.
        </div>
      )}

      {!loading && !error && filteredFindings.length > 0 && (
        <div style={{ display: "grid", gap: "12px" }}>
          {filteredFindings.map((finding) => {
            const savedAction = finding.action ?? DEFAULT_ACTION;
            const draft = drafts[finding.id] ?? toDraft(savedAction);
            const dirty = isDraftDirty(draft, savedAction);
            const isSaving = Boolean(savingIds[finding.id]);
            const feedback = saveMessages[finding.id];

            return (
              <article key={finding.id} className="panel" style={{ padding: "16px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", flexWrap: "wrap" }}>
                  <div>
                    <strong>{finding.title}</strong>
                    <div className="muted" style={{ fontSize: "0.9rem", marginTop: "4px" }}>
                      {categoryLabel(finding.category)} ? {finding.subject_name}
                      {finding.department ? ` ? ${finding.department}` : ""} ? {finding.elapsed_days}d elapsed
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                    <span className="badge">{statusLabel(savedAction.status)}</span>
                    <span className="badge">{finding.severity}</span>
                  </div>
                </div>

                <p style={{ marginTop: "10px", marginBottom: "8px" }}>{finding.description}</p>

                <div style={{ fontSize: "0.9rem", marginBottom: "6px" }}>
                  <strong>Evidence:</strong> {finding.evidence}
                </div>

                <div style={{ fontSize: "0.9rem", marginBottom: "8px" }}>
                  <strong>Recommended Action:</strong> {finding.recommended_action}
                </div>

                <div className="muted" style={{ fontSize: "0.8rem", display: "flex", gap: "16px", flexWrap: "wrap", marginBottom: "12px" }}>
                  <span>Rule: {finding.rule}</span>
                  <span>Source: {finding.source_record_type} #{finding.source_record_id}</span>
                  {Object.entries(finding.relevant_dates || {})
                    .filter(([, v]) => Boolean(v))
                    .map(([k, v]) => (
                      <span key={k}>
                        {k}: {v}
                      </span>
                    ))}
                </div>

                <div
                  style={{
                    borderTop: "1px solid rgba(148, 163, 184, 0.25)",
                    paddingTop: "12px",
                    display: "grid",
                    gap: "10px",
                  }}
                >
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                      gap: "10px",
                    }}
                  >
                    <label style={{ display: "grid", gap: "4px", fontSize: "0.85rem" }}>
                      <span className="muted">Status</span>
                      <select
                        className="input"
                        value={draft.status}
                        onChange={(e) =>
                          updateDraft(
                            finding.id,
                            { status: e.target.value as FrictionActionStatus },
                            savedAction
                          )
                        }
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">In Progress</option>
                        <option value="resolved">Resolved</option>
                      </select>
                    </label>

                    <label style={{ display: "grid", gap: "4px", fontSize: "0.85rem" }}>
                      <span className="muted">Owner</span>
                      <input
                        type="text"
                        className="input"
                        placeholder="Assign name or email"
                        value={draft.owner}
                        onChange={(e) =>
                          updateDraft(finding.id, { owner: e.target.value }, savedAction)
                        }
                      />
                    </label>

                    <label style={{ display: "grid", gap: "4px", fontSize: "0.85rem" }}>
                      <span className="muted">Due Date</span>
                      <input
                        type="date"
                        className="input"
                        value={draft.due_date}
                        onChange={(e) =>
                          updateDraft(finding.id, { due_date: e.target.value }, savedAction)
                        }
                      />
                    </label>
                  </div>

                  <label style={{ display: "grid", gap: "4px", fontSize: "0.85rem" }}>
                    <span className="muted">Action Notes</span>
                    <textarea
                      className="input"
                      rows={2}
                      placeholder="Log follow-up context, blockers, or resolution summary..."
                      value={draft.notes}
                      onChange={(e) =>
                        updateDraft(finding.id, { notes: e.target.value }, savedAction)
                      }
                    />
                  </label>

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                    <div className="muted" style={{ fontSize: "0.8rem" }}>
                      {savedAction.updated_at
                        ? `Updated ${new Date(savedAction.updated_at).toLocaleString()}${
                            savedAction.updated_by ? ` by ${savedAction.updated_by}` : ""
                          }`
                        : "No action logged yet"}
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      {feedback && (
                        <span
                          style={{
                            fontSize: "0.85rem",
                            color: feedback.type === "err" ? "#dc2626" : "#16a34a",
                          }}
                        >
                          {feedback.text}
                        </span>
                      )}
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => handleSaveAction(finding)}
                        disabled={isSaving || !dirty}
                      >
                        {isSaving ? "Saving..." : dirty ? "Save Action" : "Saved"}
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
