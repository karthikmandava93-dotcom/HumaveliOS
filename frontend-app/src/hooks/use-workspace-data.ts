"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { appendAudit, loadStore, saveStore } from "@/lib/store";
import { useAuth } from "@/components/providers/app-providers";
import type { AuditLogEntry, Employee, UserRole, WorkspaceUser } from "@/types/domain";

type AuditModule = AuditLogEntry["module"];

export const WORKSPACE_KEYS = {
  employees: ["workspace", "employees"] as const,
  backendEmployees: ["workspace", "backendEmployees"] as const,
  users: ["workspace", "users"] as const,
  candidates: ["workspace", "candidates"] as const,
  goals: ["workspace", "goals"] as const,
  auditLogs: ["workspace", "auditLogs"] as const,
};

interface BackendUserDto {
  id: number;
  email: string;
  role: string;
  is_active: boolean;
  employee_id: number | null;
  employee_name: string | null;
  employee_code?: string | null;
  created_at: string;
  updated_at: string;
}

interface BackendAuditDto {
  id: number;
  actor_user_id: number | null;
  actor_email: string;
  actor_role?: string | null;
  action: string;
  module: string;
  target_type: string | null;
  target_id: string | null;
  details: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  ip_address?: string | null;
  result?: string;
  created_at: string;
}

export interface BackendEmployeeOption {
  id: number;
  employee_id: string;
  full_name: string;
  email: string;
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const detail =
      data && typeof data === "object" && "detail" in data
        ? String((data as { detail: unknown }).detail)
        : `Request failed (${res.status})`;
    throw new Error(detail);
  }
  return data as T;
}

function mapBackendUser(dto: BackendUserDto): WorkspaceUser {
  const role = (["admin", "hr", "manager", "employee"].includes(dto.role.toLowerCase())
    ? dto.role.toLowerCase()
    : "employee") as UserRole;
  return {
    id: String(dto.id),
    email: dto.email,
    name: dto.employee_name || dto.email.split("@")[0],
    role,
    employeeId: dto.employee_id !== null ? String(dto.employee_id) : null,
    employeeCode: dto.employee_code ?? null,
    active: dto.is_active,
    createdAt: dto.created_at,
    lastLoginAt: dto.updated_at,
  };
}

const AUDIT_MODULES: AuditModule[] = [
  "Onboarding",
  "Performance",
  "Recruitment",
  "Employees",
  "Users & Access",
  "Friction Radar",
  "Lifecycle",
  "Settings",
];

function normalizeAuditModule(rawModule: string): AuditModule {
  const cleaned = rawModule.trim().toLowerCase();
  if (cleaned.includes("onboarding")) return "Onboarding";
  if (cleaned.includes("performance") || cleaned.includes("goal")) return "Performance";
  if (cleaned.includes("recruit") || cleaned.includes("candidate")) return "Recruitment";
  if (cleaned.includes("lifecycle") || cleaned.includes("exit")) return "Lifecycle";
  if (cleaned.includes("friction")) return "Friction Radar";
  if (cleaned.includes("user") || cleaned.includes("role") || cleaned.includes("auth") || cleaned.includes("access")) {
    return "Users & Access";
  }
  if (cleaned.includes("setting")) return "Settings";
  if (cleaned.includes("employee")) return "Employees";
  const exact = AUDIT_MODULES.find((m) => m.toLowerCase() === cleaned);
  return exact ?? "Users & Access";
}

function mapBackendAudit(dto: BackendAuditDto): AuditLogEntry {
  const target = [dto.target_type, dto.target_id].filter(Boolean).join(" #") || "Workspace";
  return {
    id: String(dto.id),
    timestamp: dto.created_at.endsWith("Z") ? dto.created_at : `${dto.created_at}Z`,
    actorEmail: dto.actor_email,
    actorRole: dto.actor_role ?? null,
    action: dto.action,
    module: normalizeAuditModule(dto.module),
    target,
    summary: dto.details || dto.action,
    before: dto.before ?? null,
    after: dto.after ?? null,
    ipAddress: dto.ip_address || "—",
    result: dto.result || "allowed",
  };
}

export function useEmployees() {
  const { markSynced } = useAuth();
  return useQuery({
    queryKey: WORKSPACE_KEYS.employees,
    queryFn: async () => {
      const state = loadStore();
      markSynced();
      return state.employees;
    },
  });
}

export function useBackendEmployeeOptions() {
  const { user, isAuthenticated } = useAuth();
  return useQuery({
    queryKey: WORKSPACE_KEYS.backendEmployees,
    enabled: isAuthenticated && ["admin", "hr", "manager"].includes(user.role),
    queryFn: async () => {
      return apiJson<BackendEmployeeOption[]>("/api/backend/employees?limit=100");
    },
  });
}

export function useEmployee(id: string) {
  const { data: employees, ...rest } = useEmployees();
  const employee = employees?.find((e) => e.id === id) ?? null;
  return { employee, employees: employees ?? [], ...rest };
}

export function useUpsertEmployee() {
  const queryClient = useQueryClient();
  const { user, markSynced } = useAuth();

  return useMutation({
    mutationFn: async (payload: Omit<Employee, "id" | "managerName"> & { id?: string }) => {
      const state = loadStore();
      const manager = payload.managerId
        ? state.employees.find((e) => e.id === payload.managerId)
        : null;

      const isEdit = Boolean(payload.id);
      const existing = isEdit
        ? state.employees.find((e) => e.id === payload.id)
        : undefined;

      const nextEmployee: Employee = {
        ...payload,
        id: payload.id ?? `emp-${Date.now()}`,
        managerName: manager?.fullName ?? null,
        exitDate:
          payload.status === "Exited"
            ? payload.exitDate || new Date().toISOString().slice(0, 10)
            : null,
        exitReason: payload.status === "Exited" ? payload.exitReason || "Other" : null,
        documents: existing?.documents ?? [],
        timeline: [
          ...(existing?.timeline ?? []),
          {
            id: `tl-${Date.now()}`,
            date: new Date().toISOString().slice(0, 10),
            title: isEdit ? "Profile updated" : "Joined HumaveliOS",
            description: isEdit
              ? `Updated role/details (${payload.designation}, ${payload.department}).`
              : `Added to ${payload.department} in ${payload.location}.`,
            actor: user.email,
          },
        ],
      };

      const employees = isEdit
        ? state.employees.map((e) => (e.id === nextEmployee.id ? nextEmployee : e))
        : [nextEmployee, ...state.employees];

      const auditLogs = appendAudit(state, {
        actorEmail: user.email,
        action: isEdit ? "EMPLOYEE_UPDATED" : "EMPLOYEE_CREATED",
        module: "Employees",
        target: `${nextEmployee.employeeCode} (${nextEmployee.fullName})`,
        summary: isEdit
          ? `Updated employee profile for ${nextEmployee.fullName}.`
          : `Created employee profile for ${nextEmployee.fullName}.`,
        before: existing ? { status: existing.status, department: existing.department } : null,
        after: { status: nextEmployee.status, department: nextEmployee.department },
      });

      saveStore({ ...state, employees, auditLogs });
      markSynced();
      return { employee: nextEmployee, isEdit };
    },
    onSuccess: ({ employee, isEdit }) => {
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.employees });
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.auditLogs });
      toast.success(
        isEdit
          ? `Saved changes for ${employee.fullName}`
          : `Added ${employee.fullName} to Employees 360`
      );
    },
    onError: () => {
      toast.error("Could not save employee record. Changes were rolled back.");
    },
  });
}

export function useDeleteEmployees() {
  const queryClient = useQueryClient();
  const { user, markSynced } = useAuth();

  return useMutation({
    mutationFn: async (ids: string[]) => {
      const state = loadStore();
      const removed = state.employees.filter((e) => ids.includes(e.id));
      const employees = state.employees.filter((e) => !ids.includes(e.id));
      const auditLogs = appendAudit(state, {
        actorEmail: user.email,
        action: "EMPLOYEE_DELETED",
        module: "Employees",
        target: removed.map((e) => e.employeeCode).join(", "),
        summary: `Removed ${removed.length} employee record(s).`,
      });
      saveStore({ ...state, employees, auditLogs });
      markSynced();
      return removed;
    },
    onSuccess: (removed) => {
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.employees });
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.auditLogs });
      toast.success(`Removed ${removed.length} employee record(s)`, {
        action: {
          label: "Undo",
          onClick: () => {
            const state = loadStore();
            saveStore({ ...state, employees: [...removed, ...state.employees] });
            queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.employees });
            toast.info("Restored employee record(s)");
          },
        },
      });
    },
  });
}

export function useBulkImportEmployees() {
  const queryClient = useQueryClient();
  const { user, markSynced } = useAuth();

  return useMutation({
    mutationFn: async (incoming: Employee[]) => {
      const state = loadStore();
      const employees = [...incoming, ...state.employees];
      const auditLogs = appendAudit(state, {
        actorEmail: user.email,
        action: "EMPLOYEE_CSV_IMPORT",
        module: "Employees",
        target: `${incoming.length} records`,
        summary: `Imported ${incoming.length} employee(s) via CSV.`,
      });
      saveStore({ ...state, employees, auditLogs });
      markSynced();
      return incoming.length;
    },
    onSuccess: (count) => {
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.employees });
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.auditLogs });
      toast.success(`Imported ${count} employee(s) successfully`);
    },
  });
}

export function useWorkspaceUsers() {
  const { user, isAuthenticated, markSynced } = useAuth();
  return useQuery({
    queryKey: WORKSPACE_KEYS.users,
    enabled: isAuthenticated && user.role === "admin",
    queryFn: async () => {
      const rows = await apiJson<BackendUserDto[]>("/api/backend/users");
      markSynced();
      return rows.map(mapBackendUser);
    },
  });
}

export interface UpsertWorkspaceUserPayload {
  id?: string;
  email: string;
  role: UserRole;
  active: boolean;
  password?: string;
  employeeId?: number | null;
}

export function useUpsertWorkspaceUser() {
  const queryClient = useQueryClient();
  const { markSynced } = useAuth();

  return useMutation({
    mutationFn: async (payload: UpsertWorkspaceUserPayload) => {
      const isEdit = Boolean(payload.id);
      if (isEdit && payload.id) {
        const body: Record<string, unknown> = {
          role: payload.role,
          is_active: payload.active,
        };
        if (payload.password && payload.password.trim()) {
          body.password = payload.password.trim();
        }
        const updated = await apiJson<BackendUserDto>(
          `/api/backend/users/${encodeURIComponent(payload.id)}`,
          { method: "PUT", body: JSON.stringify(body) }
        );
        if (payload.role === "employee" && payload.employeeId !== undefined) {
          await apiJson<BackendUserDto>(
            `/api/backend/users/${encodeURIComponent(payload.id)}/employee`,
            {
              method: "PUT",
              body: JSON.stringify({ employee_id: payload.employeeId }),
            }
          );
        }
        markSynced();
        return { nextUser: mapBackendUser(updated), isEdit: true };
      }

      const created = await apiJson<BackendUserDto>("/api/backend/users", {
        method: "POST",
        body: JSON.stringify({
          email: payload.email.trim().toLowerCase(),
          password: payload.password || "",
          role: payload.role,
          employee_id: payload.employeeId ?? null,
        }),
      });
      markSynced();
      return { nextUser: mapBackendUser(created), isEdit: false };
    },
    onSuccess: ({ nextUser, isEdit }) => {
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.users });
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.auditLogs });
      toast.success(
        isEdit
          ? `Updated access for ${nextUser.email}`
          : `Created workspace account for ${nextUser.email}`
      );
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not save user account");
    },
  });
}

export function useDeleteWorkspaceUser() {
  const queryClient = useQueryClient();
  const { markSynced } = useAuth();

  return useMutation({
    mutationFn: async (target: WorkspaceUser) => {
      await apiJson<{ message: string }>(
        `/api/backend/users/${encodeURIComponent(target.id)}`,
        { method: "DELETE" }
      );
      markSynced();
      return target;
    },
    onSuccess: (removed) => {
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.users });
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.auditLogs });
      toast.success(`Archived ${removed.email} (reversible for 30 days)`, {
        action: {
          label: "Undo",
          onClick: () => {
            void apiJson(`/api/backend/users/${encodeURIComponent(removed.id)}/restore`, {
              method: "POST",
            })
              .then(() => {
                queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.users });
                queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.auditLogs });
                toast.info(`Restored ${removed.email}`);
              })
              .catch((err) => {
                toast.error(err instanceof Error ? err.message : "Could not restore account");
              });
          },
        },
      });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not archive user account");
    },
  });
}

export function useCandidates() {
  const { markSynced } = useAuth();
  return useQuery({
    queryKey: WORKSPACE_KEYS.candidates,
    queryFn: async () => {
      const state = loadStore();
      markSynced();
      return state.candidates;
    },
  });
}

export function useGoals() {
  const { markSynced } = useAuth();
  return useQuery({
    queryKey: WORKSPACE_KEYS.goals,
    queryFn: async () => {
      const state = loadStore();
      markSynced();
      return state.goals;
    },
  });
}

export function useAuditLogs() {
  const { user, isAuthenticated, markSynced } = useAuth();
  return useQuery({
    queryKey: WORKSPACE_KEYS.auditLogs,
    enabled: isAuthenticated && user.role === "admin",
    queryFn: async () => {
      const rows = await apiJson<BackendAuditDto[]>("/api/backend/audit-logs?limit=200");
      markSynced();
      return rows.map(mapBackendAudit);
    },
  });
}
