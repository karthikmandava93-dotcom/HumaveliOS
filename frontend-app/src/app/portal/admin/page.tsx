"use client";

import * as React from "react";
import Link from "next/link";
import { LogOut, ShieldCheck } from "lucide-react";
import { useAuth } from "@/components/providers/app-providers";

interface RbacMatrixResponse {
  admin_hr_separated: boolean;
  roles: Array<{ id: number; key: string; label: string }>;
  grants: Record<string, string[]>;
  field_policies: Array<{
    field_key: string;
    employee_visible: boolean;
    employee_editable: boolean;
    requires_approval: boolean;
  }>;
}

export default function AdminPortalPage() {
  const { user, signOut } = useAuth();
  const [matrix, setMatrix] = React.useState<RbacMatrixResponse | null>(null);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    void fetch("/api/backend/rbac/matrix", { credentials: "include", cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => null);
        if (!r.ok) {
          setError(j?.detail || "Admin portal access denied");
          return;
        }
        setMatrix(j as RbacMatrixResponse);
      })
      .catch(() => setError("Unable to load RBAC matrix"));
  }, []);

  return (
    <div className="min-h-screen bg-background text-foreground p-6 max-w-6xl mx-auto space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-primary">
            Admin Portal · {user.email}
          </span>
          <h1 className="text-2xl font-semibold tracking-tight">System Administration &amp; RBAC Policy</h1>
          <p className="text-xs text-muted-foreground">
            Admin manages accounts, roles, security policy, and audit logs; HR data remains separated by role.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/app/users"
            className="rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium hover:bg-surface-subtle"
          >
            Users &amp; Access
          </Link>
          <Link
            href="/app/activity-logs"
            className="rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium hover:bg-surface-subtle"
          >
            Activity Logs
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

      {matrix && (
        <section className="rounded-xl border border-border bg-surface p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck className="h-4 w-4 text-primary" />
            Database-Backed Role Permissions &amp; Field Visibility Policies
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {matrix.roles.map((r) => (
              <div key={r.key} className="rounded-md border border-border p-3 text-xs space-y-1.5">
                <div className="font-semibold">{r.label} ({r.key})</div>
                <div className="text-muted-foreground">
                  {(matrix.grants[r.key] || []).join(", ") || "None"}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
