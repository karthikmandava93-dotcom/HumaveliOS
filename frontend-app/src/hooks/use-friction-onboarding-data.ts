"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { appendAudit, loadStore, saveStore } from "@/lib/store";
import { saveFindingOverride, type FindingOverride } from "@/lib/friction-radar";
import { useAuth } from "@/components/providers/app-providers";
import { WORKSPACE_KEYS } from "@/hooks/use-workspace-data";

export function useUpdateFindingOverride() {
  const queryClient = useQueryClient();
  const { user, markSynced } = useAuth();

  return useMutation({
    mutationFn: async ({
      findingId,
      findingTitle,
      patch,
    }: {
      findingId: string;
      findingTitle: string;
      patch: FindingOverride;
    }) => {
      saveFindingOverride(findingId, patch);
      const state = loadStore();
      const auditLogs = appendAudit(state, {
        actorEmail: user.email,
        action: "FRICTION_FINDING_UPDATED",
        module: "Friction Radar",
        target: findingTitle,
        summary: `Updated finding "${findingTitle}" (${Object.keys(patch).join(", ")}).`,
        after: patch as Record<string, unknown>,
      });
      saveStore({ ...state, auditLogs });
      markSynced();
      return { findingId, patch };
    },
    onSuccess: ({ patch }) => {
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.auditLogs });
      if (patch.status) {
        toast.success(`Marked finding as ${patch.status}`);
      } else if (patch.ownerEmail !== undefined) {
        toast.success("Updated finding owner");
      }
    },
  });
}

export function useLogOnboardingAction() {
  const queryClient = useQueryClient();
  const { user, markSynced } = useAuth();

  return useMutation({
    mutationFn: async ({
      employeeName,
      taskTitle,
      completed,
    }: {
      employeeName: string;
      taskTitle: string;
      completed: boolean;
    }) => {
      const state = loadStore();
      const auditLogs = appendAudit(state, {
        actorEmail: user.email,
        action: completed ? "ONBOARDING_TASK_COMPLETED" : "ONBOARDING_TASK_REOPENED",
        module: "Onboarding",
        target: `${employeeName} — ${taskTitle}`,
        summary: `${completed ? "Completed" : "Reopened"} "${taskTitle}" for ${employeeName}.`,
      });
      saveStore({ ...state, auditLogs });
      markSynced();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.auditLogs });
    },
  });
}
