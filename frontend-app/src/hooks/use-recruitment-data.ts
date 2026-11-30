"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { appendAudit, loadStore, saveStore } from "@/lib/store";
import { useAuth } from "@/components/providers/app-providers";
import { WORKSPACE_KEYS } from "@/hooks/use-workspace-data";
import type { Candidate, CandidateStage } from "@/types/domain";

export function useUpsertCandidate() {
  const queryClient = useQueryClient();
  const { user, markSynced } = useAuth();

  return useMutation({
    mutationFn: async (
      payload: Omit<Candidate, "id" | "appliedAt" | "updatedAt"> & {
        id?: string;
        appliedAt?: string;
      }
    ) => {
      const state = loadStore();
      const isEdit = Boolean(payload.id);
      const existing = isEdit
        ? state.candidates.find((c) => c.id === payload.id)
        : undefined;
      const today = new Date().toISOString().slice(0, 10);

      const nextCandidate: Candidate = {
        ...payload,
        id: payload.id ?? `cand-${Date.now()}`,
        appliedAt: existing?.appliedAt ?? payload.appliedAt ?? today,
        updatedAt: today,
      };

      const candidates = isEdit
        ? state.candidates.map((c) => (c.id === nextCandidate.id ? nextCandidate : c))
        : [nextCandidate, ...state.candidates];

      const auditLogs = appendAudit(state, {
        actorEmail: user.email,
        action: isEdit ? "CANDIDATE_UPDATED" : "CANDIDATE_CREATED",
        module: "Recruitment",
        target: `${nextCandidate.fullName} (${nextCandidate.roleTitle})`,
        summary: isEdit
          ? `Updated candidate ${nextCandidate.fullName} (${nextCandidate.stage}).`
          : `Added candidate ${nextCandidate.fullName} for ${nextCandidate.roleTitle}.`,
        before: existing ? { stage: existing.stage, score: existing.score } : null,
        after: { stage: nextCandidate.stage, score: nextCandidate.score },
      });

      saveStore({ ...state, candidates, auditLogs });
      markSynced();
      return { candidate: nextCandidate, isEdit };
    },
    onSuccess: ({ candidate, isEdit }) => {
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.candidates });
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.auditLogs });
      toast.success(
        isEdit
          ? `Updated ${candidate.fullName}`
          : `Added ${candidate.fullName} to pipeline`
      );
    },
  });
}

export function useMoveCandidateStage() {
  const queryClient = useQueryClient();
  const { user, markSynced } = useAuth();

  return useMutation({
    mutationFn: async ({ id, stage }: { id: string; stage: CandidateStage }) => {
      const state = loadStore();
      const existing = state.candidates.find((c) => c.id === id);
      if (!existing) throw new Error("Candidate not found");

      const updated: Candidate = {
        ...existing,
        stage,
        updatedAt: new Date().toISOString().slice(0, 10),
      };

      const candidates = state.candidates.map((c) => (c.id === id ? updated : c));
      const auditLogs = appendAudit(state, {
        actorEmail: user.email,
        action: "CANDIDATE_STAGE_MOVED",
        module: "Recruitment",
        target: existing.fullName,
        summary: `Moved ${existing.fullName} from ${existing.stage} to ${stage}.`,
        before: { stage: existing.stage },
        after: { stage },
      });

      saveStore({ ...state, candidates, auditLogs });
      markSynced();
      return updated;
    },
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.candidates });
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.auditLogs });
      toast.success(`Moved ${updated.fullName} to ${updated.stage}`);
    },
  });
}

export function useDeleteCandidate() {
  const queryClient = useQueryClient();
  const { user, markSynced } = useAuth();

  return useMutation({
    mutationFn: async (id: string) => {
      const state = loadStore();
      const removed = state.candidates.find((c) => c.id === id);
      if (!removed) throw new Error("Candidate not found");
      const candidates = state.candidates.filter((c) => c.id !== id);
      const auditLogs = appendAudit(state, {
        actorEmail: user.email,
        action: "CANDIDATE_DELETED",
        module: "Recruitment",
        target: removed.fullName,
        summary: `Removed candidate ${removed.fullName} from ATS.`,
      });
      saveStore({ ...state, candidates, auditLogs });
      markSynced();
      return removed;
    },
    onSuccess: (removed) => {
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.candidates });
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.auditLogs });
      toast.success(`Removed ${removed.fullName}`, {
        action: {
          label: "Undo",
          onClick: () => {
            const state = loadStore();
            saveStore({ ...state, candidates: [removed, ...state.candidates] });
            queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.candidates });
            toast.info(`Restored ${removed.fullName}`);
          },
        },
      });
    },
  });
}

export function useBulkImportCandidates() {
  const queryClient = useQueryClient();
  const { user, markSynced } = useAuth();

  return useMutation({
    mutationFn: async (incoming: Candidate[]) => {
      const state = loadStore();
      const candidates = [...incoming, ...state.candidates];
      const auditLogs = appendAudit(state, {
        actorEmail: user.email,
        action: "CANDIDATE_CSV_IMPORT",
        module: "Recruitment",
        target: `${incoming.length} candidates`,
        summary: `Imported ${incoming.length} candidate(s) via CSV.`,
      });
      saveStore({ ...state, candidates, auditLogs });
      markSynced();
      return incoming.length;
    },
    onSuccess: (count) => {
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.candidates });
      queryClient.invalidateQueries({ queryKey: WORKSPACE_KEYS.auditLogs });
      toast.success(`Imported ${count} candidate(s)`);
    },
  });
}
