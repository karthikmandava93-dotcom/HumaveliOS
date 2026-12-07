"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound, Shield, UserCheck, Users } from "lucide-react";

export type PortalKey = "employee" | "hr" | "admin";

interface PortalConfig {
  portal: PortalKey;
  targetPath: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  placeholder: string;
  requiresMfa: boolean;
}

const PORTAL_CONFIGS: Record<PortalKey, PortalConfig> = {
  employee: {
    portal: "employee",
    targetPath: "/portal/employee",
    eyebrow: "EMPLOYEE SELF-SERVICE PORTAL",
    title: "Employee Sign In",
    subtitle:
      "Access your own profile, goals, onboarding tasks, record update feed, and data correction requests.",
    placeholder: "EMP-101 or employee@company.com",
    requiresMfa: false,
  },
  hr: {
    portal: "hr",
    targetPath: "/portal/hr",
    eyebrow: "HR & PEOPLE OPERATIONS PORTAL",
    title: "HR Sign In",
    subtitle:
      "Manage workforce profiles, onboarding, performance cycles, lifecycle records, and employee correction requests.",
    placeholder: "hr@company.com",
    requiresMfa: true,
  },
  admin: {
    portal: "admin",
    targetPath: "/portal/admin",
    eyebrow: "SYSTEM ADMINISTRATION PORTAL",
    title: "Admin Sign In",
    subtitle:
      "Manage workspace accounts, RBAC roles, security policy, integrations, and read-only audit logs.",
    placeholder: "admin@company.com",
    requiresMfa: true,
  },
};

export function PortalLoginView({ portal }: { portal: PortalKey }) {
  const router = useRouter();
  const cfg = PORTAL_CONFIGS[portal];

  const [identifier, setIdentifier] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [mfaCode, setMfaCode] = React.useState("");
  const [error, setError] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (!identifier.trim() || !password) {
      setError("Invalid credentials");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
          portal: cfg.portal,
          ...(mfaCode.trim() ? { mfa_code: mfaCode.trim() } : {}),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          data && typeof data === "object" && "detail" in data
            ? String(data.detail)
            : "Invalid credentials"
        );
        return;
      }
      window.dispatchEvent(new Event("humavelios:auth-changed"));
      router.replace(cfg.targetPath);
    } catch {
      setError("Invalid credentials");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-background text-foreground flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-xl border border-border bg-surface p-6 shadow-sm space-y-5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-primary">
            {portal === "employee" && <UserCheck className="h-3.5 w-3.5" />}
            {portal === "hr" && <Users className="h-3.5 w-3.5" />}
            {portal === "admin" && <Shield className="h-3.5 w-3.5" />}
            {cfg.eyebrow}
          </span>
          <Link href="/login" className="text-muted-foreground hover:text-foreground">
            All entry points
          </Link>
        </div>

        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{cfg.title}</h1>
          <p className="mt-1 text-xs text-muted-foreground leading-relaxed">{cfg.subtitle}</p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger"
          >
            {error}
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-foreground">
              {portal === "employee" ? "Employee ID or Email" : "Account Email"}
            </label>
            <input
              type="text"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={cfg.placeholder}
              autoComplete="username"
              className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              autoComplete="current-password"
              className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
            />
          </div>

          {cfg.requiresMfa && (
            <div>
              <label className="flex items-center gap-1 text-xs font-medium text-foreground">
                <KeyRound className="h-3.5 w-3.5 text-primary" />
                Authenticator MFA Code (when MFA is enabled)
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="6-digit code"
                className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:opacity-95 disabled:opacity-60"
          >
            {loading ? "Verifying portal access..." : `Continue to ${cfg.title}`}
          </button>
        </form>

        <div className="border-t border-border pt-3 flex items-center justify-between text-xs text-muted-foreground">
          <Link href="/login/employee" className="hover:text-foreground">
            Employee login
          </Link>
          <Link href="/login/hr" className="hover:text-foreground">
            HR login
          </Link>
          <Link href="/login/admin" className="hover:text-foreground">
            Admin login
          </Link>
        </div>
      </div>
    </main>
  );
}
