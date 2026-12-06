"use client";

import * as React from "react";
import { ThemeProvider } from "next-themes";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { loadStore } from "@/lib/store";
import type { SessionUser, UserRole } from "@/types/domain";

const AUTH_TOKEN_KEY = "peopleos_access_token";
const AUTH_USER_KEY = "peopleos_auth_user";

interface AuthContextValue {
  user: SessionUser;
  lastSyncedAt: Date;
  markSynced: () => void;
  signOut: () => void;
}

const DEFAULT_USER: SessionUser = {
  id: "usr-admin-1",
  email: "admin@humavelios.cv",
  name: "Workspace Admin",
  role: "admin",
  employeeId: null,
  avatarInitials: "WA",
};

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AppProviders");
  return ctx;
}

function parseStoredUser(): SessionUser {
  if (typeof window === "undefined") return DEFAULT_USER;
  try {
    const raw = localStorage.getItem(AUTH_USER_KEY);
    if (!raw) return DEFAULT_USER;
    const parsed = JSON.parse(raw) as {
      id?: string;
      email?: string;
      role?: string;
      name?: string;
      employeeId?: string | null;
      employee_id?: string | null;
    };

    const store = loadStore();
    const workspaceMatch = store.users.find(
      (u) =>
        (parsed.id && u.id === parsed.id) ||
        (parsed.email && u.email.toLowerCase() === parsed.email.toLowerCase())
    );

    const email = workspaceMatch?.email || parsed.email || DEFAULT_USER.email;
    const rawRole = (workspaceMatch?.role || parsed.role || "admin").toLowerCase();
    const role = (["admin", "hr", "manager", "employee"].includes(rawRole)
      ? rawRole
      : "admin") as UserRole;
    const name = workspaceMatch?.name || parsed.name || email.split("@")[0];
    const employeeId =
      workspaceMatch?.employeeId ?? parsed.employeeId ?? parsed.employee_id ?? null;

    const initials =
      name
        .split(/[\s._-]+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("") || "U";

    return {
      id: workspaceMatch?.id || parsed.id || DEFAULT_USER.id,
      email,
      name,
      role,
      employeeId,
      avatarInitials: initials,
    };
  } catch {
    return DEFAULT_USER;
  }
}

export function AppProviders({ children }: { children: React.ReactNode }) {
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

  const [user, setUser] = React.useState<SessionUser>(DEFAULT_USER);
  const [lastSyncedAt, setLastSyncedAt] = React.useState<Date>(() => new Date());

  React.useEffect(() => {
    const syncUser = () => setUser(parseStoredUser());
    syncUser();
    window.addEventListener("storage", syncUser);
    window.addEventListener("humavelios:auth-changed", syncUser);
    return () => {
      window.removeEventListener("storage", syncUser);
      window.removeEventListener("humavelios:auth-changed", syncUser);
    };
  }, []);

  const markSynced = React.useCallback(() => {
    setLastSyncedAt(new Date());
  }, []);

  const signOut = React.useCallback(() => {
    if (typeof window !== "undefined") {
      localStorage.removeItem(AUTH_TOKEN_KEY);
      localStorage.removeItem(AUTH_USER_KEY);
      document.cookie = "humavelios_session=; Path=/; Max-Age=0; SameSite=Lax";
      window.location.replace("/login");
    }
  }, []);

  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
      <QueryClientProvider client={queryClient}>
        <AuthContext.Provider value={{ user, lastSyncedAt, markSynced, signOut }}>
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
