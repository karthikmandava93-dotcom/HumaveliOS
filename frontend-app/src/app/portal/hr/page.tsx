"use client";

import * as React from "react";
import Link from "next/link";
import { Inbox, LogOut, Users } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/app-providers";

interface HrCorrectionRow {
  id: number;
  employee_name: string;
  employee_code: string;
  field_key: string;
  proposed_value: string;
  reason: string;
  status: string;
  decision_note: string | null;
}

export default function HrPortalPage() {
  const { user, signOut } = useAuth();
  const [requests, setRequests] = React.useState<HrCorrectionRow[]>([]);
  const [notes, setNotes] = React.useState<Record<number, string>>({});
  const [error, setError] = React.useState("");

  const loadInbox = React.useCallback(async () => {
    const res = await fetch("/api/backend/hr/correction-requests", {
      credentials: "include",
      cache: "no-store",
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      setError(json?.detail || "HR portal access denied");
      return;
    }
    setRequests(json as HrCorrectionRow[]);
    setError("");
  }, []);

  React.useEffect(() => {
    const t = window.setTimeout(() => { void loadInbox(); }, 0);
    return () => window.clearTimeout(t);
  }, [loadInbox]);

  async function decide(id: number, status: "Accepted" | "Rejected" | "In review") {
    const note = (notes[id] || "").trim() || (status === "Rejected" ? "Rejected by HR" : "Reviewed by HR");
    const res = await fetch(`/api/backend/hr/correction-requests/${id}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, decision_note: note }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => null);
      toast.error(j?.detail || "Failed to update correction request");
      return;
    }
    toast.success(`Marked request #${id} as ${status}`);
    await loadInbox();
  }

  return (
    <div className="min-h-screen bg-background text-foreground p-6 max-w-6xl mx-auto space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-primary">
            HR Portal · {user.email}
          </span>
          <h1 className="text-2xl font-semibold tracking-tight">People Operations &amp; Correction Inbox</h1>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/app/employees"
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium hover:bg-surface-subtle"
          >
            <Users className="h-3.5 w-3.5" />
            Employees 360
          </Link>
          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium text-danger"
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
          <Inbox className="h-4 w-4 text-primary" />
          Employee Correction Requests ({requests.length})
        </div>
        {requests.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4">No employee correction requests pending.</p>
        ) : (
          <div className="space-y-3 text-xs">
            {requests.map((r) => (
              <div key={r.id} className="rounded-md border border-border p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    {r.employee_name} ({r.employee_code}) · {r.field_key} → {r.proposed_value}
                  </span>
                  <span className="font-medium text-primary">{r.status}</span>
                </div>
                <p className="text-muted-foreground">Reason: {r.reason}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    placeholder="Decision note..."
                    value={notes[r.id] ?? ""}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [r.id]: e.target.value }))}
                    className="flex-1 min-w-[180px] rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => void decide(r.id, "In review")}
                    className="rounded-md border border-border bg-surface-subtle px-2.5 py-1.5 font-medium"
                  >
                    In review
                  </button>
                  <button
                    type="button"
                    onClick={() => void decide(r.id, "Accepted")}
                    className="rounded-md bg-primary px-3 py-1.5 font-medium text-white"
                  >
                    Accept &amp; Notify
                  </button>
                  <button
                    type="button"
                    onClick={() => void decide(r.id, "Rejected")}
                    className="rounded-md border border-danger/40 bg-danger/10 px-3 py-1.5 font-medium text-danger"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
