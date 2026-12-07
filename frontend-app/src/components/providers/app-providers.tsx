"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { ThemeProvider } from "next-themes";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import type { SessionUser, UserRole } from "@/types/domain";

const LEGACY_KEYS = ["peopleos_access_token", "peopleos_auth_user"];

interface AuthContextValue {
  user: SessionUser;
  isAuthenticated: boolean;
  isLoading: boolean;
  lastSyncedAt: Date;
  markSynced: () => void;
  refreshSession: () => Promise<void>;
  signOut: () => Promise<void>;
}

const GUEST_USER: SessionUser = {
  id: "",
  email: "",
  name: "Signing in...",
  role: "employee",
  employeeId: null,
  avatarInitials: "HV",
};

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AppProviders");
  return ctx;
}

function normalizeServerUser(raw: {
  id?: string | number;
  sub?: string | number;
  email?: string;
  role?: string;
  name?: string;
  employee_id?: string | number | null;
  employee_code?: string | null;
}): SessionUser {
  const email = raw.email || "";
  const rawRole = (raw.role || "employee").toLowerCase();
  const role = (["admin", "hr", "manager", "employee"].includes(rawRole)
    ? rawRole
    : "employee") as UserRole;
  const name = raw.name || (email ? email.split("@")[0] : "Workspace User");
  const initials =
    name
      .split(/[\s._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "HV";

  return {
    id: String(raw.id ?? raw.sub ?? ""),
    email,
    name,
    role,
    employeeId:
      raw.employee_id !== undefined && raw.employee_id !== null
        ? String(raw.employee_id)
        : raw.employee_code ?? null,
    avatarInitials: initials,
  };
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: true,
            retry: 1,
          },
        },
      })
  );

  const [user, setUser] = React.useState<SessionUser>(GUEST_USER);
  const [isAuthenticated, setIsAuthenticated] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(true);
  const [lastSyncedAt, setLastSyncedAt] = React.useState<Date>(() => new Date());

  const refreshSession = React.useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });
      if (!res.ok) {
        setUser(GUEST_USER);
        setIsAuthenticated(false);
        if (pathname?.startsWith("/app") && typeof window !== "undefined") {
          window.location.replace("/login");
        }
        return;
      }
      const data = (await res.json()) as { user?: Record<string, unknown> };
      if (data?.user) {
        setUser(normalizeServerUser(data.user));
        setIsAuthenticated(true);
      } else {
        setUser(GUEST_USER);
        setIsAuthenticated(false);
      }
    } catch {
      setIsAuthenticated(false);
    } finally {
      setIsLoading(false);
    }
  }, [pathname]);

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      LEGACY_KEYS.forEach((k) => localStorage.removeItem(k));
    }
    const timer = window.setTimeout(() => { void refreshSession(); }, 0);
    const handler = () => {
      void refreshSession();
    };
    window.addEventListener("humavelios:auth-changed", handler);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("humavelios:auth-changed", handler);
    };
  }, [refreshSession]);

  const markSynced = React.useCallback(() => {
    setLastSyncedAt(new Date());
  }, []);

  const signOut = React.useCallback(async () => {
    if (typeof window !== "undefined") {
      LEGACY_KEYS.forEach((k) => localStorage.removeItem(k));
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      }).catch(() => null);
      queryClient.clear();
      setUser(GUEST_USER);
      setIsAuthenticated(false);
      window.location.replace("/login");
    }
  }, [queryClient]);

  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
      <QueryClientProvider client={queryClient}>
        <AuthContext.Provider
          value={{
            user,
            isAuthenticated,
            isLoading,
            lastSyncedAt,
            markSynced,
            refreshSession,
            signOut,
          }}
        >
          {children}
          <Toaster
            position="bottom-right"
            toastOptions={{
              className:
                "border border-border bg-surface text-foreground shadow-md text-sm",
            }}
          />
        </AuthContext.Provider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
