"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  AlertCircle,
  Check,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserX,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/app-providers";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useBackendEmployeeOptions,
  useDeleteWorkspaceUser,
  useUpsertWorkspaceUser,
  useWorkspaceUsers,
} from "@/hooks/use-workspace-data";
import { formatRelativeTime, formatRoleLabel } from "@/lib/utils";
import type { UserRole, WorkspaceUser } from "@/types/domain";

const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{10,}$/;

const userSchema = z.object({
  email: z.string().trim().email("Valid email is required"),
  role: z.enum(["admin", "hr", "manager", "employee"]),
  employeeId: z.string().optional(),
  password: z.string().optional().or(z.literal("")),
  active: z.boolean(),
});

type UserFormValues = z.infer<typeof userSchema>;

interface ProvisionedCredentialSummary {
  email: string;
  password: string;
  role: UserRole;
}

const ROLE_BADGE: Record<UserRole, "primary" | "info" | "warning" | "neutral"> = {
  admin: "primary",
  hr: "info",
  manager: "warning",
  employee: "neutral",
};

const PERMISSION_MATRIX: Array<{
  capability: string;
  admin: boolean;
  hr: boolean;
  manager: boolean;
  employee: boolean;
}> = [
  { capability: "Overview & Performance Goals", admin: true, hr: true, manager: true, employee: true },
  { capability: "Employees 360 & People Analytics", admin: true, hr: true, manager: true, employee: false },
  { capability: "Friction Radar & AI Onboarding", admin: true, hr: true, manager: true, employee: false },
  { capability: "Recruitment & ATS + Lifecycle/Exits", admin: true, hr: true, manager: false, employee: false },
  { capability: "Users & Access + Activity Audit Logs", admin: true, hr: false, manager: false, employee: false },
];

function generateStrongPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghjkmnpqrstuvwxyz";
  const digits = "23456789";
  const symbols = "@#$%&*!";
  const all = upper + lower + digits + symbols;
  let out =
    upper[Math.floor(Math.random() * upper.length)] +
    lower[Math.floor(Math.random() * lower.length)] +
    digits[Math.floor(Math.random() * digits.length)] +
    symbols[Math.floor(Math.random() * symbols.length)];
  for (let i = 0; i < 8; i++) {
    out += all[Math.floor(Math.random() * all.length)];
  }
  return out;
}

export default function UsersAccessPage() {
  const { user: currentUser } = useAuth();
  const { data: users = [], isLoading, isError, error } = useWorkspaceUsers();
  const { data: backendEmployees = [] } = useBackendEmployeeOptions();
  const upsertUser = useUpsertWorkspaceUser();
  const deleteUser = useDeleteWorkspaceUser();

  const [search, setSearch] = React.useState("");
  const [roleFilter, setRoleFilter] = React.useState("all");
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingUser, setEditingUser] = React.useState<WorkspaceUser | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState<WorkspaceUser | null>(null);
  const [showPassword, setShowPassword] = React.useState(false);
  const [lastProvisioned, setLastProvisioned] =
    React.useState<ProvisionedCredentialSummary | null>(null);

  const activeAdminCount = React.useMemo(
    () => users.filter((u) => u.role === "admin" && u.active).length,
    [users]
  );

  const isProtectedAdmin = React.useCallback(
    (target: WorkspaceUser) => {
      const isSelf =
        target.id === currentUser.id ||
        target.email.toLowerCase() === currentUser.email.toLowerCase();
      const isLastActiveAdmin =
        target.role === "admin" && target.active && activeAdminCount <= 1;
      return isSelf || isLastActiveAdmin;
    },
    [activeAdminCount, currentUser.email, currentUser.id]
  );

  React.useEffect(() => {
    const handler = () => {
      setEditingUser(null);
      setModalOpen(true);
    };
    window.addEventListener("humavelios:invite-user", handler);
    return () => window.removeEventListener("humavelios:invite-user", handler);
  }, []);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<UserFormValues>({
    resolver: zodResolver(userSchema),
    defaultValues: {
      email: "",
      role: "employee",
      employeeId: "",
      password: "",
      active: true,
    },
  });

  React.useEffect(() => {
    if (!modalOpen) return;
    setShowPassword(false);
    if (editingUser) {
      reset({
        email: editingUser.email,
        role: editingUser.role,
        employeeId: editingUser.employeeId ?? "",
        password: "",
        active: editingUser.active,
      });
    } else {
      reset({
        email: "",
        role: "employee",
        employeeId: "",
        password: generateStrongPassword(),
        active: true,
      });
    }
  }, [modalOpen, editingUser, reset]);

  const filteredUsers = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.employeeCode ?? "").toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter]);

  const copyCredentials = async (summary: ProvisionedCredentialSummary) => {
    const loginUrl =
      typeof window !== "undefined" ? `${window.location.origin}/login` : "/login";
    const text = [
      "HumaveliOS Login Credentials (one-time handoff)",
      `Email: ${summary.email}`,
      `Role: ${formatRoleLabel(summary.role)}`,
      `Initial Password: ${summary.password}`,
      `Login URL: ${loginUrl}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied login details to clipboard");
    } catch {
      toast.info("Copy credentials directly from the banner");
    }
  };

  const onSubmit = async (values: UserFormValues) => {
    const pwd = (values.password || "").trim();
    if (!editingUser && !STRONG_PASSWORD_REGEX.test(pwd)) {
      setError("password", {
        message: "Min 10 chars with uppercase, lowercase, number, and symbol.",
      });
      return;
    }
    if (editingUser && pwd.length > 0 && !STRONG_PASSWORD_REGEX.test(pwd)) {
      setError("password", {
        message: "Min 10 chars with uppercase, lowercase, number, and symbol.",
      });
      return;
    }

    const numericEmpId =
      values.employeeId && /^\d+$/.test(values.employeeId)
        ? Number(values.employeeId)
        : null;

    await upsertUser.mutateAsync({
      id: editingUser?.id,
      email: values.email.trim().toLowerCase(),
      role: values.role,
      active: values.active,
      password: pwd || undefined,
      employeeId: numericEmpId,
    });

    if (!editingUser) {
      setLastProvisioned({
        email: values.email.trim().toLowerCase(),
        password: pwd,
        role: values.role,
      });
    }
    setModalOpen(false);
  };

  const toggleActive = async (target: WorkspaceUser) => {
    if (isProtectedAdmin(target)) {
      toast.error("Last active administrator or current session cannot be deactivated.");
      return;
    }
    await upsertUser.mutateAsync({
      id: target.id,
      email: target.email,
      role: target.role,
      active: !target.active,
    });
  };

  const inputCls =
    "mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Users &amp; Access
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Server-enforced workspace accounts, RBAC role assignments, last-admin protection, and 30-day reversible archiving.
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => {
            setEditingUser(null);
            setModalOpen(true);
          }}
        >
          <Plus className="h-3.5 w-3.5" />
          Create user
        </Button>
      </div>

      {lastProvisioned && (
        <Card className="border-primary/40 bg-primary/5">
          <CardContent className="p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 text-xs">
              <div className="font-semibold text-foreground text-sm">
                One-time credential handoff — {lastProvisioned.email}
              </div>
              <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1">
                <span>
                  Role: <strong className="text-foreground">{formatRoleLabel(lastProvisioned.role)}</strong>
                </span>
                <span>
                  Initial Password:{" "}
                  <code className="rounded bg-surface px-1.5 py-0.5 text-foreground border border-border">
                    {lastProvisioned.password}
                  </code>
                </span>
                <span>(Stored hashed server-side; dismiss once shared)</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => copyCredentials(lastProvisioned)}
              >
                <Copy className="h-3.5 w-3.5" />
                Copy details
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setLastProvisioned(null)}
              >
                Dismiss
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {isError && (
        <div className="flex items-center gap-2 rounded-md border border-danger/40 bg-danger/5 px-4 py-3 text-sm text-danger">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error instanceof Error ? error.message : "Failed to load workspace accounts."}</span>
        </div>
      )}

      <Card>
        <CardContent className="p-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, email, or Employee ID..."
                className="w-full rounded-md border border-border bg-surface pl-9 pr-3 py-2 text-sm text-foreground"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label="Filter by role"
              className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
            >
              <option value="all">All roles</option>
              <option value="admin">Admin</option>
              <option value="hr">HR</option>
              <option value="manager">Manager</option>
              <option value="employee">Employee</option>
            </select>
          </div>

          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-surface-subtle text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5">User</th>
                    <th className="px-3 py-2.5">Role</th>
                    <th className="px-3 py-2.5">Linked Employee</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Updated</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredUsers.map((account) => {
                    const guarded = isProtectedAdmin(account);
                    return (
                      <tr key={account.id} className="hover:bg-surface-subtle/60">
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-foreground flex items-center gap-1.5">
                            <span>{account.name}</span>
                            {guarded && (
                              <span title="Protected administrator account">
                                <Lock className="h-3 w-3 text-primary" />
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {account.email}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge variant={ROLE_BADGE[account.role]}>
                            {formatRoleLabel(account.role)}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-muted-foreground">
                          {account.employeeCode
                            ? `${account.employeeCode} (${account.name})`
                            : account.employeeId
                            ? `Employee #${account.employeeId}`
                            : "Unlinked"}
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge variant={account.active ? "success" : "neutral"}>
                            {account.active ? "Active" : "Disabled"}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-muted-foreground tabular-nums">
                          {formatRelativeTime(account.lastLoginAt)}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={guarded}
                              title={
                                guarded
                                  ? "Protected admin cannot be deactivated"
                                  : account.active
                                  ? "Disable account"
                                  : "Enable account"
                              }
                              aria-label={`Toggle active for ${account.email}`}
                              onClick={() => toggleActive(account)}
                            >
                              <UserX className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Edit ${account.email}`}
                              onClick={() => {
                                setEditingUser(account);
                                setModalOpen(true);
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={guarded}
                              title={
                                guarded
                                  ? "Protected admin cannot be archived"
                                  : "Archive account (reversible 30 days)"
                              }
                              aria-label={`Archive ${account.email}`}
                              onClick={() => setConfirmDelete(account)}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-danger" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Role Permission Matrix
            </CardTitle>
            <CardDescription>
              Server-enforced access boundaries across backend endpoints and workspace navigation
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-surface-subtle font-medium text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5">Workspace Module / Capability</th>
                  <th className="px-3 py-2.5 text-center">Admin</th>
                  <th className="px-3 py-2.5 text-center">HR</th>
                  <th className="px-3 py-2.5 text-center">Manager</th>
                  <th className="px-3 py-2.5 text-center">Employee</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {PERMISSION_MATRIX.map((row) => (
                  <tr key={row.capability}>
                    <td className="px-3 py-2.5 font-medium text-foreground">
                      {row.capability}
                    </td>
                    {(["admin", "hr", "manager", "employee"] as const).map((role) => (
                      <td key={role} className="px-3 py-2.5 text-center">
                        {row[role] ? (
                          <Check className="mx-auto h-4 w-4 text-success" />
                        ) : (
                          <span className="text-muted-foreground/50">—</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={modalOpen}
        onOpenChange={setModalOpen}
        title={editingUser ? `Edit ${editingUser.email}` : "Create workspace user"}
        description="Credentials are hashed server-side using PBKDF2-SHA256. Role or status updates immediately revoke active sessions."
        maxWidthClassName="max-w-md"
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-foreground">
              Work / Login email
            </label>
            <input
              type="email"
              disabled={Boolean(editingUser)}
              {...register("email")}
              className={inputCls}
            />
            {errors.email && (
              <p className="mt-1 text-xs text-danger">{errors.email.message}</p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-foreground">Role</label>
              <select
                {...register("role")}
                disabled={Boolean(editingUser && isProtectedAdmin(editingUser))}
                className={inputCls}
              >
                <option value="admin">Admin</option>
                <option value="hr">HR</option>
                <option value="manager">Manager</option>
                <option value="employee">Employee</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-foreground">
                Link Employee Profile
              </label>
              <select {...register("employeeId")} className={inputCls}>
                <option value="">Not linked</option>
                {backendEmployees.map((e) => (
                  <option key={e.id} value={String(e.id)}>
                    {e.employee_id} — {e.full_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-foreground">
                {editingUser ? "Reset password (optional)" : "Initial password"}
              </label>
              <button
                type="button"
                onClick={() =>
                  setValue("password", generateStrongPassword(), {
                    shouldValidate: true,
                  })
                }
                className="text-xs font-medium text-primary hover:underline"
              >
                Generate strong password
              </button>
            </div>
            <div className="relative mt-1">
              <input
                type={showPassword ? "text" : "password"}
                {...register("password")}
                placeholder={
                  editingUser
                    ? "Leave blank to keep existing password"
                    : "Min 10 chars, upper, lower, number, symbol"
                }
                className="w-full rounded-md border border-border bg-surface px-3 py-2 pr-9 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.password && (
              <p className="mt-1 text-xs text-danger">{errors.password.message}</p>
            )}
          </div>

          <label className="flex items-center gap-2 text-xs text-foreground">
            <input
              type="checkbox"
              disabled={Boolean(editingUser && isProtectedAdmin(editingUser))}
              {...register("active")}
              className="h-4 w-4 accent-primary"
            />
            Account active
          </label>

          <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting || upsertUser.isPending}
            >
              {editingUser ? "Save changes" : "Create user"}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null);
        }}
        title="Archive workspace account?"
        description={`Archive ${confirmDelete?.email ?? ""} and revoke active sessions immediately. This action can be restored within 30 days.`}
        confirmLabel="Archive account"
        variant="danger"
        loading={deleteUser.isPending}
        onConfirm={async () => {
          if (!confirmDelete) return;
          await deleteUser.mutateAsync(confirmDelete);
          setConfirmDelete(null);
        }}
      />
    </div>
  );
}
