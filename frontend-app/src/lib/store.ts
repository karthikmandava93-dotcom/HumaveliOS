import {
  SEED_AUDIT_LOGS,
  SEED_CANDIDATES,
  SEED_EMPLOYEES,
  SEED_GOALS,
  SEED_USERS,
} from "@/data/seed";
import type {
  AuditLogEntry,
  Candidate,
  Employee,
  PerformanceGoal,
  WorkspaceUser,
} from "@/types/domain";

const STORAGE_KEY = "humavelios_workspace_v2";

export interface WorkspaceStoreState {
  employees: Employee[];
  users: WorkspaceUser[];
  candidates: Candidate[];
  goals: PerformanceGoal[];
  auditLogs: AuditLogEntry[];
}

function getDefaultState(): WorkspaceStoreState {
  return {
    employees: SEED_EMPLOYEES,
    users: SEED_USERS,
    candidates: SEED_CANDIDATES,
    goals: SEED_GOALS,
    auditLogs: SEED_AUDIT_LOGS,
  };
}

export function loadStore(): WorkspaceStoreState {
  if (typeof window === "undefined") return getDefaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = getDefaultState();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<WorkspaceStoreState>;
    const defaults = getDefaultState();
    return {
      employees: parsed.employees ?? defaults.employees,
      users: parsed.users ?? defaults.users,
      candidates: parsed.candidates ?? defaults.candidates,
      goals: parsed.goals ?? defaults.goals,
      auditLogs: parsed.auditLogs ?? defaults.auditLogs,
    };
  } catch {
    return getDefaultState();
  }
}

export function saveStore(state: WorkspaceStoreState): WorkspaceStoreState {
  if (typeof window !== "undefined") {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }
  return state;
}

export function appendAudit(
  state: WorkspaceStoreState,
  entry: Omit<AuditLogEntry, "id" | "timestamp" | "ipAddress">
): AuditLogEntry[] {
  const record: AuditLogEntry = {
    ...entry,
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ipAddress: "127.0.0.1",
  };
  return [record, ...state.auditLogs].slice(0, 500);
}

export function authenticateProvisionedUser(
  identifier: string,
  password: string
): WorkspaceUser | null {
  const cleanId = identifier.trim().toLowerCase();
  if (!cleanId || !password) return null;
  const state = loadStore();
  const matched = state.users.find((u) => {
    if (!u.active || !u.initialPassword) return false;
    const byEmail = u.email.toLowerCase() === cleanId;
    const byEmpId = (u.employeeId ?? "").toLowerCase() === cleanId;
    return (byEmail || byEmpId) && u.initialPassword === password;
  });
  if (!matched) return null;

  const updatedUser: WorkspaceUser = {
    ...matched,
    lastLoginAt: new Date().toISOString(),
  };
  const users = state.users.map((u) => (u.id === matched.id ? updatedUser : u));
  const auditLogs = appendAudit(state, {
    actorEmail: updatedUser.email,
    action: "USER_LOGIN",
    module: "Users & Access",
    target: updatedUser.employeeId ? `${updatedUser.email} (${updatedUser.employeeId})` : updatedUser.email,
    summary: "Signed in with assigned workspace credentials.",
  });
  saveStore({ ...state, users, auditLogs });
  return updatedUser;
}

export function resetStoreToSeed(): WorkspaceStoreState {
  const fresh = getDefaultState();
  return saveStore(fresh);
}
export function resetStore(): WorkspaceStoreState {
  return resetStoreToSeed();
}
