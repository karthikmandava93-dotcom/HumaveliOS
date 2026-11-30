"use client";

import * as React from "react";
import { ThemeProvider } from "next-themes";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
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
    const parsed = JSON.parse(raw) as { email?: string; role?: string; name?: string; id?: string };
    const email = parsed.email || DEFAULT_USER.email;
    const role = (["admin", "hr", "manager", "employee"].includes(
      (parsed.role || "").toLowerCase()
    )
      ? (parsed.role || "admin").toLowerCase()
      : "admin") as UserRole;
    const name = parsed.name || email.split("@")[0];
    const initials = name
      .split(/[\s._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "U";

    return {
      id: parsed.id || DEFAULT_USER.id,
      email,
      name,
      role,
      employeeId: null,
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
    setUser(parseStoredUser());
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
