"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, FileEdit, History, LogOut } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/app-providers";

interface FeedUpdate {
  id: number;
  field_key: string;
  old_value: string | null;
  new_value: string | null;
  changed_by_role: string;
  created_at: string;
  acknowledged_at: string | null;
}

interface CorrectionItem {
  id: number;
  field_key: string;
  proposed_value: string;
  reason: string;
  status: string;
  decision_note: string | null;
}

interface EmployeePortalPayload {
  profile: {
    employee_id: string;
    full_name: string;
    email: string;
    department?: string;
    designation?: string;
    location?: string | null;
    status: string;
  };
  updates_to_my_record: FeedUpdate[];
  correction_requests: CorrectionItem[];
}

export default function EmployeePortalPage() {
  const { user, signOut } = useAuth();
  const [data, setData] = React.useState<EmployeePortalPayload | null>(null);
  const [error, setError] = React.useState("");
  const [fieldKey, setFieldKey] = React.useState("location");
  const [proposedValue, setProposedValue] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const loadPortal = React.useCallback(async () => {
    try {
      const res = await fetch("/api/backend/portal/employee/summary", {
        credentials: "include",
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.detail || "Unable to load Employee Portal");
        return;
      }
      setData(json as EmployeePortalPayload);
      setError("");
    } catch {
      setError("Unable to reach Employee Portal API");
    }
  }, []);

  React.useEffect(() => {
    const t = window.setTimeout(() => { void loadPortal(); }, 0);
    return () => window.clearTimeout(t);
  }, [loadPortal]);

  async function handleAcknowledge(eventId: number) {
    const res = await fetch(`/api/backend/portal/employee/feed/${eventId}/acknowledge`, {
      method: "POST",
      credentials: "include",
    });
    if (res.ok) {
      toast.success("Record update acknowledged");
      await loadPortal();
    }
  }

  async function handleSubmitCorrection(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/backend/portal/employee/correction-requests", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ field_key: fieldKey, proposed_value: proposedValue, reason }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => null);
        toast.error(j?.detail || "Could not submit correction request");
        return;
      }
      setProposedValue("");
      setReason("");
      toast.success("Correction request submitted to HR");
      await loadPortal();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground p-6 max-w-5xl mx-auto space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-primary">
            Employee Portal · {user.email}
          </span>
          <h1 className="text-2xl font-semibold tracking-tight">
            {data?.profile.full_name ?? user.name}
          </h1>
          <p className="text-xs text-muted-foreground">
            {data?.profile.employee_id ? `${data.profile.employee_id} · ` : ""}
            {data?.profile.designation ?? "Employee"} · {data?.profile.department ?? ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/app/performance"
            className="rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium hover:bg-surface-subtle"
          >
            My Goals
          </Link>
          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium text-danger hover:bg-surface-subtle"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </header>

      {error && (
        <div role="alert" className="rounded-md border border-danger/40 bg-danger/10 p-3 text-xs text-danger">
          {error}
        </div>
      )}

      <section className="rounded-xl border border-border bg-surface p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <History className="h-4 w-4 text-primary" />
          Updates to My Record
        </div>
        <p className="text-xs text-muted-foreground">
          Read-only log of employee-visible profile changes saved by HR. Acknowledge updates or request a correction below.
        </p>
        {!data || data.updates_to_my_record.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4">No employee-visible record updates yet.</p>
        ) : (
          <div className="divide-y divide-border border border-border rounded-md">
            {data.updates_to_my_record.map((ev) => (
              <div key={ev.id} className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-medium text-foreground">
                    {ev.field_key}: <span className="line-through text-muted-foreground">{ev.old_value}</span>{" "}
                    → <span className="text-primary font-semibold">{ev.new_value}</span>
                  </div>
                  <div className="text-muted-foreground mt-0.5">
                    Updated by {ev.changed_by_role} · {new Date(ev.created_at).toLocaleDateString()}
                  </div>
                </div>
                {ev.acknowledged_at ? (
                  <span className="inline-flex items-center gap-1 text-success font-medium">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Acknowledged
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleAcknowledge(ev.id)}
                    className="rounded-md border border-border bg-surface-subtle px-2.5 py-1 font-medium hover:bg-surface"
                  >
                    Acknowledge
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleSubmitCorrection}
          className="rounded-xl border border-border bg-surface p-5 space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <FileEdit className="h-4 w-4 text-primary" />
            Request Record Correction
          </div>
          <div>
            <label className="block text-xs font-medium">Field</label>
            <select
              value={fieldKey}
              onChange={(e) => setFieldKey(e.target.value)}
              className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-xs"
            >
              <option value="location">Location</option>
              <option value="phone">Phone</option>
              <option value="department">Department</option>
              <option value="designation">Designation</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium">Proposed Value</label>
            <input
              type="text"
              required
              value={proposedValue}
              onChange={(e) => setProposedValue(e.target.value)}
              className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">Reason</label>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-md bg-primary px-3.5 py-2 text-xs font-medium text-white disabled:opacity-60"
          >
            {submitting ? "Submitting..." : "Submit Correction Request"}
          </button>
        </form>

        <div className="rounded-xl border border-border bg-surface p-5 space-y-3">
          <div className="text-sm font-semibold">My Correction Requests</div>
          {!data || data.correction_requests.length === 0 ? (
            <p className="text-xs text-muted-foreground py-4">No correction requests filed.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {data.correction_requests.map((cr) => (
                <div key={cr.id} className="rounded-md border border-border p-3 space-y-1">
                  <div className="flex items-center justify-between font-medium">
                    <span>
                      {cr.field_key} → {cr.proposed_value}
                    </span>
                    <span className="text-primary">{cr.status}</span>
                  </div>
                  <p className="text-muted-foreground">{cr.reason}</p>
                  {cr.decision_note && (
                    <p className="text-foreground">HR note: {cr.decision_note}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
