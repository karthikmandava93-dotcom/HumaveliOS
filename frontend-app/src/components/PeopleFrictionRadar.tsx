"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";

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
  };
  findings: FrictionFinding[];
}

interface PeopleFrictionRadarProps {
  apiBaseUrl?: string;
  authToken?: string | null;
  userRole?: string | null;
}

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
  for (const key of ["humavelios_token", "peopleos_token", "access_token", "token"]) {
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
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load People Friction Radar.");
    } finally {
      setLoading(false);
    }
  }, [apiBaseUrl, authToken, isAuthorized]);

  useEffect(() => {
    fetchRadar();
  }, [fetchRadar]);

  const filteredFindings = useMemo(() => {
    const list = data?.findings ?? [];
    return list.filter((item) => {
      if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
      if (severityFilter !== "all" && item.severity !== severityFilter) return false;
      return true;
    });
  }, [data, categoryFilter, severityFilter]);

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
          <div className="stat-label">High Priority</div>
          <div className="stat-value">{summary.high_priority}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Needs Review</div>
          <div className="stat-value">{summary.needs_review}</div>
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
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Needs Review">Needs Review</option>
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
          {filteredFindings.map((finding) => (
            <article key={finding.id} className="panel" style={{ padding: "16px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", flexWrap: "wrap" }}>
                <div>
                  <strong>{finding.title}</strong>
                  <div className="muted" style={{ fontSize: "0.9rem", marginTop: "4px" }}>
                    {categoryLabel(finding.category)} • {finding.subject_name}
                    {finding.department ? ` • ${finding.department}` : ""} • {finding.elapsed_days}d elapsed
                  </div>
                </div>
                <span className="badge">{finding.severity}</span>
              </div>

              <p style={{ marginTop: "10px", marginBottom: "8px" }}>{finding.description}</p>

              <div style={{ fontSize: "0.9rem", marginBottom: "6px" }}>
                <strong>Evidence:</strong> {finding.evidence}
              </div>

              <div style={{ fontSize: "0.9rem", marginBottom: "8px" }}>
                <strong>Recommended Action:</strong> {finding.recommended_action}
              </div>

              <div className="muted" style={{ fontSize: "0.8rem", display: "flex", gap: "16px", flexWrap: "wrap" }}>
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
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
