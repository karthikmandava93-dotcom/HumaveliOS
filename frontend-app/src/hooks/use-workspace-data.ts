"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { appendAudit, loadStore, saveStore } from "@/lib/store";
import { useAuth } from "@/components/providers/app-providers";
import type { Employee, WorkspaceUser } from "@/types/domain";

export const WORKSPACE_KEYS = {
  employees: ["workspace", "employees"] as const,
  users: ["workspace", "users"] as const,
  candidates: ["workspace", "candidates"] as const,
  goals: ["workspace", "goals"] as const,
  auditLogs: ["workspace", "auditLogs"] as const,
};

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
        exitDate: payload.status === "Exited" ? payload.exitDate || new Date().toISOString().slice(0, 10) : null,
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
  const { markSynced } = useAuth();
  return useQuery({
    queryKey: WORKSPACE_KEYS.users,
    queryFn: async () => {
      const state = loadStore();
      markSynced();
      return state.users;
    },
  });
}

export function useUpsertWorkspaceUser() {
  const queryClient = useQueryClient();
  const { user: actor, markSynced } = useAuth();

  return useMutation({
    mutationFn: async (
      payload: Omit<WorkspaceUser, "id" | "createdAt" | "lastLoginAt"> & { id?: string }
    ) => {
      const state = loadStore();
      const isEdit = Boolean(payload.id);
      const existing = isEdit ? state.users.find((u) => u.id === payload.id) : undefined;

      const nextUser: WorkspaceUser = {
        ...payload,
        id: payload.id ?? `usr-${Date.now()}`,
        createdAt: existing?.createdAt ?? new Date().toISOString(),
        lastLoginAt: existing?.lastLoginAt ?? null,
      };

      const users = isEdit
        ? state.users.map((u) => (u.id === nextUser.id ? nextUser : u))
        : [nextUser, ...state.users];

      const auditLogs = appendAudit(state, {
        actorEmail: actor.email,
        action: isEdit ? "USER_UPDATED" : "USER_PROVISIONED",
        module: "Users & Access",
        target: nextUser.employeeId ? `${nextUser.email} (${nextUser.employeeId})` : nextUser.email,
        summary: isEdit
          ? `Updated access for ${nextUser.email} (${nextUser.role.toUpperCase()}).`
          : `Created account for ${nextUser.email} (${nextUser.role.toUpperCase()}) with initial password.`,
        before: existing ? { role: existing.role, active: existing.active, employeeId: existing.employeeId } : null,
        after: { role: nextUser.role, active: nextUser.active, employeeId: nextUser.employeeId },
      });

      saveStore({ ...state, users, auditLogs });
      markSynced();
      return { nextUser, isEdit };
    },
    onSuccess: ({ nextUser, isEdit }) => {
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.users });
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.auditLogs });
      toast.success(
        isEdit
          ? `Updated access for ${nextUser.email}`
          : `Account created for ${nextUser.email}`
      );
    },
  });
}

export function useDeleteWorkspaceUser() {
  const queryClient = useQueryClient();
  const { user: actor, markSynced } = useAuth();

  return useMutation({
    mutationFn: async (id: string) => {
      const state = loadStore();
      const removed = state.users.find((u) => u.id === id);
      if (!removed) throw new Error("User not found");
      const users = state.users.filter((u) => u.id !== id);
      const auditLogs = appendAudit(state, {
        actorEmail: actor.email,
        action: "USER_DELETED",
        module: "Users & Access",
        target: removed.email,
        summary: `Deleted workspace account ${removed.email}.`,
      });
      saveStore({ ...state, users, auditLogs });
      markSynced();
      return removed;
    },
    onSuccess: (removed) => {
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.users });
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.auditLogs });
      toast.success(`Deleted ${removed.email}`, {
        action: {
          label: "Undo",
          onClick: () => {
            const state = loadStore();
            saveStore({ ...state, users: [removed, ...state.users] });
            queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.users });
            toast.info(`Restored ${removed.email}`);
          },
        },
      });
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
  const { markSynced } = useAuth();
  return useQuery({
    queryKey: WORKSPACE_KEYS.auditLogs,
    queryFn: async () => {
      const state = loadStore();
      markSynced();
      return state.auditLogs;
    },
  });
}

