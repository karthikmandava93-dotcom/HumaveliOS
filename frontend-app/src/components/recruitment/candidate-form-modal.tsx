"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useUpsertCandidate } from "@/hooks/use-recruitment-data";
import {
  DEPARTMENTS,
  LOCATIONS,
  type Candidate,
  type CandidateStage,
} from "@/types/domain";

const STAGES: CandidateStage[] = [
  "Applied",
  "Screening",
  "Interview",
  "Offer",
  "Hired",
  "Rejected",
  "Withdrawn",
];

const SOURCES = [
  "LinkedIn",
  "Referral",
  "Careers Page",
  "Agency",
  "GitHub",
] as const;

const candidateSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required"),
  email: z.string().trim().email("Valid email is required"),
  roleTitle: z.string().trim().min(2, "Role title is required"),
  department: z.string().min(1, "Select a department"),
  location: z.string().min(1, "Select a location"),
  stage: z.enum([
    "Applied",
    "Screening",
    "Interview",
    "Offer",
    "Hired",
    "Rejected",
    "Withdrawn",
  ]),
  source: z.enum(SOURCES),
  score: z.string().optional(),
  resumeUrl: z.string().optional(),
  notes: z.string().optional(),
});

type CandidateFormValues = z.infer<typeof candidateSchema>;

interface CandidateFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  candidate?: Candidate | null;
}

export function CandidateFormModal({
  open,
  onOpenChange,
  candidate,
}: CandidateFormModalProps) {
  const upsert = useUpsertCandidate();
  const isEdit = Boolean(candidate);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CandidateFormValues>({
    resolver: zodResolver(candidateSchema),
    defaultValues: {
      fullName: "",
      email: "",
      roleTitle: "Senior Backend Engineer",
      department: DEPARTMENTS[0],
      location: LOCATIONS[0],
      stage: "Applied",
      source: "LinkedIn",
      score: "",
      resumeUrl: "",
      notes: "",
    },
  });

  React.useEffect(() => {
    if (!open) return;
    if (candidate) {
      reset({
        fullName: candidate.fullName,
        email: candidate.email,
        roleTitle: candidate.roleTitle,
        department: candidate.department,
        location: candidate.location,
        stage: candidate.stage,
        source: candidate.source,
        score: candidate.score !== null ? String(candidate.score) : "",
        resumeUrl: candidate.resumeUrl ?? "",
        notes: candidate.notes,
      });
    } else {
      reset({
        fullName: "",
        email: "",
        roleTitle: "Senior Backend Engineer",
        department: DEPARTMENTS[0],
        location: LOCATIONS[0],
        stage: "Applied",
        source: "LinkedIn",
        score: "",
        resumeUrl: "",
        notes: "",
      });
    }
  }, [open, candidate, reset]);

  const onSubmit = async (values: CandidateFormValues) => {
    const parsedScore =
      values.score && values.score.trim() !== ""
        ? Math.min(100, Math.max(0, Number(values.score)))
        : null;

    await upsert.mutateAsync({
      id: candidate?.id,
      fullName: values.fullName,
      email: values.email,
      roleTitle: values.roleTitle,
      department: values.department,
      location: values.location,
      stage: values.stage,
      source: values.source,
      score: Number.isNaN(parsedScore) ? null : parsedScore,
      resumeUrl: values.resumeUrl?.trim() || null,
      notes: values.notes?.trim() || "",
    });
    onOpenChange(false);
  };

  const inputCls =
    "mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";
  const labelCls = "block text-xs font-medium text-foreground";

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={isEdit ? `Edit ${candidate?.fullName}` : "Add candidate"}
      description="Track candidate details, interview score, and pipeline stage."
      maxWidthClassName="max-w-xl"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls}>Full name</label>
            <input {...register("fullName")} className={inputCls} />
            {errors.fullName && (
              <p className="mt-1 text-xs text-danger">{errors.fullName.message}</p>
            )}
          </div>

          <div>
            <label className={labelCls}>Email</label>
            <input type="email" {...register("email")} className={inputCls} />
            {errors.email && (
              <p className="mt-1 text-xs text-danger">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label className={labelCls}>Role title</label>
            <input {...register("roleTitle")} className={inputCls} />
            {errors.roleTitle && (
              <p className="mt-1 text-xs text-danger">{errors.roleTitle.message}</p>
            )}
          </div>

          <div>
            <label className={labelCls}>Department</label>
            <select {...register("department")} className={inputCls}>
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>Location</label>
            <select {...register("location")} className={inputCls}>
              {LOCATIONS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>Pipeline stage</label>
            <select {...register("stage")} className={inputCls}>
              {STAGES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>Source</label>
            <select {...register("source")} className={inputCls}>
              {SOURCES.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>Rubric score (0–100, optional)</label>
            <input
              type="number"
              min={0}
              max={100}
              placeholder="Unscored"
              {...register("score")}
              className={inputCls}
            />
          </div>
        </div>

        <div>
          <label className={labelCls}>Resume URL (optional)</label>
          <input
            {...register("resumeUrl")}
            placeholder="https://..."
            className={inputCls}
          />
        </div>

        <div>
          <label className={labelCls}>Evaluator notes</label>
          <textarea
            rows={3}
            {...register("notes")}
            placeholder="Key strengths, rubric highlights, next steps..."
            className={inputCls}
          />
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={isSubmitting || upsert.isPending}>
            {isEdit ? "Save changes" : "Add candidate"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
