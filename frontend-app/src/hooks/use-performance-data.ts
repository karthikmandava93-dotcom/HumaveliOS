"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { appendAudit, loadStore, saveStore } from "@/lib/store";
import { useAuth } from "@/components/providers/app-providers";
import { WORKSPACE_KEYS } from "@/hooks/use-workspace-data";
import type { GoalPriority, GoalStatus, PerformanceGoal } from "@/types/domain";

export function useUpsertGoal() {
  const queryClient = useQueryClient();
  const { user, markSynced } = useAuth();

  return useMutation({
    mutationFn: async (
      payload: Omit<PerformanceGoal, "id" | "employeeName" | "department" | "updatedAt"> & {
        id?: string;
      }
    ) => {
      const state = loadStore();
      const employee = state.employees.find((e) => e.id === payload.employeeId);
      if (!employee) throw new Error("Selected employee not found");

      const isEdit = Boolean(payload.id);
      const existing = isEdit
        ? state.goals.find((g) => g.id === payload.id)
        : undefined;
      const today = new Date().toISOString().slice(0, 10);

      const clampedProgress = Math.min(100, Math.max(0, payload.progress));
      const derivedStatus: GoalStatus =
        clampedProgress === 100 && payload.status !== "On Hold"
          ? "Completed"
          : payload.status;

      const nextGoal: PerformanceGoal = {
        ...payload,
        id: payload.id ?? `goal-${Date.now()}`,
        employeeName: employee.fullName,
        department: employee.department,
        progress: clampedProgress,
        status: derivedStatus,
        updatedAt: today,
      };

      const goals = isEdit
        ? state.goals.map((g) => (g.id === nextGoal.id ? nextGoal : g))
        : [nextGoal, ...state.goals];

      const auditLogs = appendAudit(state, {
        actorEmail: user.email,
        action: isEdit ? "GOAL_UPDATED" : "GOAL_CREATED",
        module: "Performance",
        target: `${nextGoal.title} (${nextGoal.employeeName})`,
        summary: isEdit
          ? `Updated goal "${nextGoal.title}" (${nextGoal.progress}%, ${nextGoal.status}).`
          : `Created goal "${nextGoal.title}" for ${nextGoal.employeeName}.`,
        before: existing ? { progress: existing.progress, status: existing.status } : null,
        after: { progress: nextGoal.progress, status: nextGoal.status },
      });

      saveStore({ ...state, goals, auditLogs });
      markSynced();
      return { goal: nextGoal, isEdit };
    },
    onSuccess: ({ goal, isEdit }) => {
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.goals });
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.auditLogs });
      toast.success(
        isEdit ? `Updated goal "${goal.title}"` : `Added goal "${goal.title}"`
      );
    },
  });
}

export function useUpdateGoalProgress() {
  const queryClient = useQueryClient();
  const { user, markSynced } = useAuth();

  return useMutation({
    mutationFn: async ({ id, progress }: { id: string; progress: number }) => {
      const state = loadStore();
      const existing = state.goals.find((g) => g.id === id);
      if (!existing) throw new Error("Goal not found");

      const clamped = Math.min(100, Math.max(0, progress));
      const nextStatus: GoalStatus =
        clamped === 100
          ? "Completed"
          : existing.status === "Completed"
            ? "In Progress"
            : clamped > 0 && existing.status === "Not Started"
              ? "In Progress"
              : existing.status;

      const updated: PerformanceGoal = {
        ...existing,
        progress: clamped,
        status: nextStatus,
        updatedAt: new Date().toISOString().slice(0, 10),
      };

      const goals = state.goals.map((g) => (g.id === id ? updated : g));
      const auditLogs = appendAudit(state, {
        actorEmail: user.email,
        action: "GOAL_PROGRESS_UPDATED",
        module: "Performance",
        target: existing.title,
        summary: `Updated progress on "${existing.title}" to ${clamped}%.`,
        before: { progress: existing.progress },
        after: { progress: clamped },
      });

      saveStore({ ...state, goals, auditLogs });
      markSynced();
      return updated;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.goals });
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.auditLogs });
    },
  });
}

export function useDeleteGoal() {
  const queryClient = useQueryClient();
  const { user, markSynced } = useAuth();

  return useMutation({
    mutationFn: async (id: string) => {
      const state = loadStore();
      const removed = state.goals.find((g) => g.id === id);
      if (!removed) throw new Error("Goal not found");
      const goals = state.goals.filter((g) => g.id !== id);
      const auditLogs = appendAudit(state, {
        actorEmail: user.email,
        action: "GOAL_DELETED",
        module: "Performance",
        target: removed.title,
        summary: `Deleted goal "${removed.title}".`,
      });
      saveStore({ ...state, goals, auditLogs });
      markSynced();
      return removed;
    },
    onSuccess: (removed) => {
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.goals });
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.auditLogs });
      toast.success(`Deleted goal "${removed.title}"`, {
        action: {
          label: "Undo",
          onClick: () => {
            const state = loadStore();
            saveStore({ ...state, goals: [removed, ...state.goals] });
            queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.goals });
            toast.info(`Restored "${removed.title}"`);
          },
        },
      });
    },
  });
}

export type GoalInputValues = {
  employeeId: string;
  title: string;
  category: "Delivery" | "Quality" | "Customer" | "Growth" | "Operations";
  cycle: string;
  priority: GoalPriority;
  progress: number;
  status: GoalStatus;
  dueDate: string;
};
