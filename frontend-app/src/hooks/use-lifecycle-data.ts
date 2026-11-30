"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { appendAudit, loadStore, saveStore } from "@/lib/store";
import { useAuth } from "@/components/providers/app-providers";
import { WORKSPACE_KEYS } from "@/hooks/use-workspace-data";
import {
  ALLOWED_STATUS_TRANSITIONS,
  type Employee,
  type EmployeeStatus,
} from "@/types/domain";

export function useTransitionEmployeeLifecycle() {
  const queryClient = useQueryClient();
  const { user, markSynced } = useAuth();

  return useMutation({
    mutationFn: async ({
      employeeId,
      nextStatus,
      exitDate,
      exitReason,
    }: {
      employeeId: string;
      nextStatus: EmployeeStatus;
      exitDate?: string | null;
      exitReason?: string | null;
    }) => {
      const state = loadStore();
      const existing = state.employees.find((e) => e.id === employeeId);
      if (!existing) throw new Error("Employee not found");

      const allowed = ALLOWED_STATUS_TRANSITIONS[existing.status];
      if (!allowed.includes(nextStatus) && existing.status !== nextStatus) {
        throw new Error(
          `Cannot transition from ${existing.status} to ${nextStatus}.`
        );
      }

      const today = new Date().toISOString().slice(0, 10);
      const resolvedExitDate =
        nextStatus === "Exited" ? exitDate || today : null;
      const resolvedExitReason =
        nextStatus === "Exited" ? exitReason || "Other" : null;

      const updated: Employee = {
        ...existing,
        status: nextStatus,
        exitDate: resolvedExitDate,
        exitReason: resolvedExitReason,
        timeline: [
          ...(existing.timeline ?? []),
          {
            id: `tl-${Date.now()}`,
            date: today,
            title: `Status changed to ${nextStatus}`,
            description:
              nextStatus === "Exited"
                ? `Completed exit (${resolvedExitReason}) on ${resolvedExitDate}.`
                : `Transitioned from ${existing.status} to ${nextStatus}.`,
            actor: user.email,
          },
        ],
      };

      const employees = state.employees.map((e) =>
        e.id === employeeId ? updated : e
      );
      const auditLogs = appendAudit(state, {
        actorEmail: user.email,
        action: "LIFECYCLE_STATUS_CHANGED",
        module: "Lifecycle",
        target: `${existing.employeeCode} (${existing.fullName})`,
        summary: `Changed ${existing.fullName} status from ${existing.status} to ${nextStatus}.`,
        before: { status: existing.status, exitDate: existing.exitDate },
        after: { status: nextStatus, exitDate: resolvedExitDate },
      });

      saveStore({ ...state, employees, auditLogs });
      markSynced();
      return updated;
    },
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.employees });
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.auditLogs });
      toast.success(`${updated.fullName} is now ${updated.status}`);
    },
    onError: (err: Error) => {
      toast.error(err.message || "Could not update lifecycle status.");
    },
  });
}
