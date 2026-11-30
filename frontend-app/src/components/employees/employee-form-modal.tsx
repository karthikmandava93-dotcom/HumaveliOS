"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useUpsertEmployee } from "@/hooks/use-workspace-data";
import {
  ALLOWED_STATUS_TRANSITIONS,
  DEPARTMENTS,
  DESIGNATIONS,
  EMPLOYMENT_TYPES,
  LOCATIONS,
  type Employee,
  type EmployeeStatus,
  type EmploymentType,
} from "@/types/domain";

const employeeSchema = z.object({
  employeeCode: z
    .string()
    .trim()
    .min(3, "Employee code is required (e.g. EMP-1031)"),
  fullName: z.string().trim().min(2, "Full name is required"),
  email: z.string().trim().email("Enter a valid work email"),
  department: z.string().min(1, "Select a department"),
  designation: z.string().min(1, "Select a designation"),
  employmentType: z.enum(EMPLOYMENT_TYPES),
  location: z.string().min(1, "Select a location"),
  managerId: z.string().optional(),
  status: z.enum(["Onboarding", "Active", "On Leave", "Offboarding", "Exited"]),
  dateOfJoining: z.string().min(1, "Joining date is required"),
  exitDate: z.string().optional(),
  exitReason: z.string().optional(),
  performanceScore: z.string().optional(),
  compensationBand: z.string().optional(),
  baseSalaryInr: z.string().optional(),
  skillsCsv: z.string().optional(),
});

type EmployeeFormValues = z.infer<typeof employeeSchema>;

interface EmployeeFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee?: Employee | null;
  allEmployees: Employee[];
}

export function EmployeeFormModal({
  open,
  onOpenChange,
  employee,
  allEmployees,
}: EmployeeFormModalProps) {
  const upsert = useUpsertEmployee();
  const isEdit = Boolean(employee);

  const nextCode = React.useMemo(() => {
    const maxNum = allEmployees.reduce((max, item) => {
      const m = item.employeeCode.match(/(\d+)$/);
      const num = m ? Number(m[1]) : 1000;
      return Math.max(max, num);
    }, 1000);
    return `EMP-${maxNum + 1}`;
  }, [allEmployees]);

  const allowedStatuses: EmployeeStatus[] = React.useMemo(() => {
    if (!employee) return ["Onboarding", "Active"];
    return [employee.status, ...ALLOWED_STATUS_TRANSITIONS[employee.status]];
  }, [employee]);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<EmployeeFormValues>({
    resolver: zodResolver(employeeSchema),
    defaultValues: {
      employeeCode: nextCode,
      fullName: "",
      email: "",
      department: DEPARTMENTS[0],
      designation: DESIGNATIONS[3],
      employmentType: "Full-Time",
      location: LOCATIONS[0],
      managerId: "",
      status: "Onboarding",
      dateOfJoining: new Date().toISOString().slice(0, 10),
      exitDate: "",
      exitReason: "",
      performanceScore: "",
      compensationBand: "L4",
      baseSalaryInr: "",
      skillsCsv: "",
    },
  });

  React.useEffect(() => {
    if (!open) return;
    if (employee) {
      reset({
        employeeCode: employee.employeeCode,
        fullName: employee.fullName,
        email: employee.email,
        department: employee.department,
        designation: employee.designation,
        employmentType: employee.employmentType,
        location: employee.location,
        managerId: employee.managerId ?? "",
        status: employee.status,
        dateOfJoining: employee.dateOfJoining,
        exitDate: employee.exitDate ?? "",
        exitReason: employee.exitReason ?? "",
        performanceScore:
          employee.performanceScore !== null ? String(employee.performanceScore) : "",
        compensationBand: employee.compensationBand ?? "",
        baseSalaryInr:
          employee.baseSalaryInr !== null ? String(employee.baseSalaryInr) : "",
        skillsCsv: employee.skills.join(", "),
      });
    } else {
      reset({
        employeeCode: nextCode,
        fullName: "",
        email: "",
        department: DEPARTMENTS[0],
        designation: DESIGNATIONS[3],
        employmentType: "Full-Time",
        location: LOCATIONS[0],
        managerId: "",
        status: "Onboarding",
        dateOfJoining: new Date().toISOString().slice(0, 10),
        exitDate: "",
        exitReason: "",
        performanceScore: "",
        compensationBand: "L4",
        baseSalaryInr: "",
        skillsCsv: "",
      });
    }
  }, [open, employee, nextCode, reset]);

  const watchedStatus = watch("status");

  const onSubmit = async (values: EmployeeFormValues) => {
    const parsedScore =
      values.performanceScore && values.performanceScore.trim() !== ""
        ? Math.min(100, Math.max(0, Number(values.performanceScore)))
        : null;
    const parsedSalary =
      values.baseSalaryInr && values.baseSalaryInr.trim() !== ""
        ? Number(values.baseSalaryInr)
        : null;

    await upsert.mutateAsync({
      id: employee?.id,
      employeeCode: values.employeeCode,
      fullName: values.fullName,
      email: values.email,
      department: values.department,
      designation: values.designation,
      employmentType: values.employmentType as EmploymentType,
      location: values.location,
      managerId: values.managerId || null,
      status: values.status as EmployeeStatus,
      dateOfJoining: values.dateOfJoining,
      exitDate: values.status === "Exited" ? values.exitDate || null : null,
      exitReason: values.status === "Exited" ? values.exitReason || null : null,
      performanceScore: Number.isNaN(parsedScore) ? null : parsedScore,
      compensationBand: values.compensationBand?.trim() || null,
      baseSalaryInr: Number.isNaN(parsedSalary) ? null : parsedSalary,
      skills: (values.skillsCsv ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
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
      title={isEdit ? `Edit ${employee?.fullName}` : "Add employee"}
      description={
        isEdit
          ? "Update profile details. Status transitions follow workspace lifecycle rules."
          : "Create a new employee profile in Employees 360."
      }
      maxWidthClassName="max-w-2xl"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls}>Employee code</label>
            <input {...register("employeeCode")} className={inputCls} />
            {errors.employeeCode && (
              <p className="mt-1 text-xs text-danger">{errors.employeeCode.message}</p>
            )}
          </div>

          <div>
            <label className={labelCls}>Full name</label>
            <input
              {...register("fullName")}
              placeholder="e.g. Aditi Deshpande"
              className={inputCls}
            />
            {errors.fullName && (
              <p className="mt-1 text-xs text-danger">{errors.fullName.message}</p>
            )}
          </div>

          <div>
            <label className={labelCls}>Work email</label>
            <input
              type="email"
              {...register("email")}
              placeholder="name@humavelios.cv"
              className={inputCls}
            />
            {errors.email && (
              <p className="mt-1 text-xs text-danger">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label className={labelCls}>Department</label>
            <select {...register("department")} className={inputCls}>
              {DEPARTMENTS.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>Designation</label>
            <select {...register("designation")} className={inputCls}>
              {DESIGNATIONS.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>Employment type</label>
            <select {...register("employmentType")} className={inputCls}>
              {EMPLOYMENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>Location</label>
            <select {...register("location")} className={inputCls}>
              {LOCATIONS.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>Reporting manager</label>
            <select {...register("managerId")} className={inputCls}>
              <option value="">No manager (Executive)</option>
              {allEmployees
                .filter((e) => e.id !== employee?.id && e.status !== "Exited")
                .map((mgr) => (
                  <option key={mgr.id} value={mgr.id}>
                    {mgr.fullName} ({mgr.designation})
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>Status</label>
            <select {...register("status")} className={inputCls}>
              {allowedStatuses.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>Date of joining</label>
            <input type="date" {...register("dateOfJoining")} className={inputCls} />
            {errors.dateOfJoining && (
              <p className="mt-1 text-xs text-danger">{errors.dateOfJoining.message}</p>
            )}
          </div>

          {watchedStatus === "Exited" && (
            <>
              <div>
                <label className={labelCls}>Exit date</label>
                <input type="date" {...register("exitDate")} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Exit reason</label>
                <select {...register("exitReason")} className={inputCls}>
                  <option value="Career Growth">Career Growth</option>
                  <option value="Compensation">Compensation</option>
                  <option value="Relocation">Relocation</option>
                  <option value="Higher Education">Higher Education</option>
                  <option value="Personal">Personal</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </>
          )}

          <div>
            <label className={labelCls}>Performance score (0–100, optional)</label>
            <input
              type="number"
              min={0}
              max={100}
              placeholder="Leave blank for Not rated"
              {...register("performanceScore")}
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls}>Compensation band</label>
            <input
              {...register("compensationBand")}
              placeholder="e.g. L5"
              className={inputCls}
            />
          </div>
        </div>

        <div>
          <label className={labelCls}>Skills (comma-separated)</label>
          <input
            {...register("skillsCsv")}
            placeholder="TypeScript, Next.js, PostgreSQL"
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
            {isSubmitting || upsert.isPending
              ? "Saving..."
              : isEdit
                ? "Save changes"
                : "Create employee"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
