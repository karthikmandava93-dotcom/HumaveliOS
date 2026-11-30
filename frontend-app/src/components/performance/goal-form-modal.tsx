"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useUpsertGoal } from "@/hooks/use-performance-data";
import type {
  Employee,
  GoalPriority,
  GoalStatus,
  PerformanceGoal,
} from "@/types/domain";

const CATEGORIES = [
  "Delivery",
  "Quality",
  "Customer",
  "Growth",
  "Operations",
] as const;

const PRIORITIES: GoalPriority[] = ["Low", "Medium", "High"];
const STATUSES: GoalStatus[] = [
  "Not Started",
  "In Progress",
  "Completed",
  "On Hold",
];

const goalSchema = z.object({
  employeeId: z.string().min(1, "Select an owner"),
  title: z.string().trim().min(3, "Goal title is required"),
  category: z.enum(CATEGORIES),
  cycle: z.string().trim().min(2, "Cycle is required"),
  priority: z.enum(["Low", "Medium", "High"]),
  progress: z.coerce.number().min(0).max(100),
  status: z.enum(["Not Started", "In Progress", "Completed", "On Hold"]),
  dueDate: z.string().min(1, "Due date is required"),
});

type GoalFormValues = z.infer<typeof goalSchema>;

interface GoalFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  goal?: PerformanceGoal | null;
  employees: Employee[];
}

export function GoalFormModal({
  open,
  onOpenChange,
  goal,
  employees,
}: GoalFormModalProps) {
  const upsert = useUpsertGoal();
  const isEdit = Boolean(goal);

  const activeEmployees = React.useMemo(
    () => employees.filter((e) => e.status !== "Exited"),
    [employees]
  );

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<GoalFormValues>({
    resolver: zodResolver(goalSchema) as never,
    defaultValues: {
      employeeId: activeEmployees[0]?.id ?? "",
      title: "",
      category: "Delivery",
      cycle: "2026 Q4",
      priority: "High",
      progress: 0,
      status: "Not Started",
      dueDate: "2026-12-20",
    },
  });

  React.useEffect(() => {
    if (!open) return;
    if (goal) {
      reset({
        employeeId: goal.employeeId,
        title: goal.title,
        category: goal.category,
        cycle: goal.cycle,
        priority: goal.priority,
        progress: goal.progress,
        status: goal.status,
        dueDate: goal.dueDate,
      });
    } else {
      reset({
        employeeId: activeEmployees[0]?.id ?? "",
        title: "",
        category: "Delivery",
        cycle: "2026 Q4",
        priority: "High",
        progress: 0,
        status: "Not Started",
        dueDate: "2026-12-20",
      });
    }
  }, [open, goal, activeEmployees, reset]);

  const onSubmit = async (values: GoalFormValues) => {
    await upsert.mutateAsync({
      id: goal?.id,
      employeeId: values.employeeId,
      title: values.title,
      category: values.category,
      cycle: values.cycle,
      priority: values.priority,
      progress: values.progress,
      status: values.status,
      dueDate: values.dueDate,
    });
    onOpenChange(false);
  };

  const inputCls =
    "mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";
  const labelCls = "block text-xs font-medium text-foreground";

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={isEdit ? "Edit goal" : "Create performance goal"}
      description="Assign measurable outcomes, target dates, and cycle alignment."
      maxWidthClassName="max-w-lg"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div>
          <label className={labelCls}>Goal title</label>
          <input
            {...register("title")}
            placeholder="e.g. Automate weekly compliance reporting"
            className={inputCls}
          />
          {errors.title && (
            <p className="mt-1 text-xs text-danger">{errors.title.message}</p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls}>Owner</label>
            <select {...register("employeeId")} className={inputCls}>
              {activeEmployees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.fullName} ({emp.department})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>Category</label>
            <select {...register("category")} className={inputCls}>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>Cycle</label>
            <select {...register("cycle")} className={inputCls}>
              <option value="2026 Q4">2026 Q4</option>
              <option value="2026 Q3">2026 Q3</option>
              <option value="2027 Q1">2027 Q1</option>
            </select>
          </div>

          <div>
            <label className={labelCls}>Priority</label>
            <select {...register("priority")} className={inputCls}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>Status</label>
            <select {...register("status")} className={inputCls}>
              {STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>Due date</label>
            <input type="date" {...register("dueDate")} className={inputCls} />
          </div>
        </div>

        <div>
          <label className={labelCls}>Completion progress (0–100%)</label>
          <input
            type="number"
            min={0}
            max={100}
            {...register("progress")}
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
            {isEdit ? "Save changes" : "Create goal"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
