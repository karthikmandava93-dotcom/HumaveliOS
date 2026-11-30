"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Check,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserX,
} from "lucide-react";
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
  useDeleteWorkspaceUser,
  useEmployees,
  useUpsertWorkspaceUser,
  useWorkspaceUsers,
} from "@/hooks/use-workspace-data";
import { formatRelativeTime, formatRoleLabel } from "@/lib/utils";
import type { UserRole, WorkspaceUser } from "@/types/domain";

const userSchema = z.object({
  name: z.string().trim().min(2, "Name is required"),
  email: z.string().trim().email("Valid email is required"),
  role: z.enum(["admin", "hr", "manager", "employee"]),
  employeeId: z.string().optional(),
  active: z.boolean(),
});

type UserFormValues = z.infer<typeof userSchema>;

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

export default function UsersAccessPage() {
  const { data: users = [], isLoading } = useWorkspaceUsers();
  const { data: employees = [] } = useEmployees();
  const upsertUser = useUpsertWorkspaceUser();
  const deleteUser = useDeleteWorkspaceUser();

  const [search, setSearch] = React.useState("");
  const [roleFilter, setRoleFilter] = React.useState("all");
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingUser, setEditingUser] = React.useState<WorkspaceUser | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState<WorkspaceUser | null>(null);

  const employeeLookup = React.useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees]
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
    formState: { errors, isSubmitting },
  } = useForm<UserFormValues>({
    resolver: zodResolver(userSchema),
    defaultValues: {
      name: "",
      email: "",
      role: "employee",
      employeeId: "",
      active: true,
    },
  });

  React.useEffect(() => {
    if (!modalOpen) return;
    if (editingUser) {
      reset({
        name: editingUser.name,
        email: editingUser.email,
        role: editingUser.role,
        employeeId: editingUser.employeeId ?? "",
        active: editingUser.active,
      });
    } else {
      reset({
        name: "",
        email: "",
        role: "employee",
        employeeId: "",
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
        u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter]);

  const onSubmit = async (values: UserFormValues) => {
    await upsertUser.mutateAsync({
      id: editingUser?.id,
      name: values.name,
      email: values.email,
      role: values.role,
      employeeId: values.employeeId || null,
      active: values.active,
    });
    setModalOpen(false);
  };

  const toggleActive = async (target: WorkspaceUser) => {
    await upsertUser.mutateAsync({
      id: target.id,
      name: target.name,
      email: target.email,
      role: target.role,
      employeeId: target.employeeId,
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
            Manage workspace accounts, RBAC role assignments, and employee profile
            linking.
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
          Invite user
        </Button>
      </div>

      {/* Accounts table */}
      <Card>
        <CardContent className="p-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search accounts by name or email..."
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
              {Array.from({ length: 5 }).map((_, i) => (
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
                    <th className="px-3 py-2.5">Last Active</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredUsers.map((account) => {
                    const emp = account.employeeId
                      ? employeeLookup.get(account.employeeId)
                      : null;
                    return (
                      <tr key={account.id} className="hover:bg-surface-subtle/60">
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-foreground">
                            {account.name}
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
                          {emp ? `${emp.fullName} (${emp.employeeCode})` : "Unlinked"}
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
                              title={account.active ? "Disable account" : "Enable account"}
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
                              aria-label={`Delete ${account.email}`}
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

      {/* Role Permission Matrix */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Role Permission Matrix
            </CardTitle>
            <CardDescription>
              Single-source-of-truth module access enforced across navigation and routes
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

      {/* Invite / Edit User Modal */}
      <Dialog
        open={modalOpen}
        onOpenChange={setModalOpen}
        title={editingUser ? `Edit ${editingUser.email}` : "Invite workspace user"}
        description="Assign a role and optionally link this login to an Employee 360 profile."
        maxWidthClassName="max-w-md"
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-foreground">
              Full name
            </label>
            <input {...register("name")} className={inputCls} />
            {errors.name && (
              <p className="mt-1 text-xs text-danger">{errors.name.message}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground">
              Work email
            </label>
            <input type="email" {...register("email")} className={inputCls} />
            {errors.email && (
              <p className="mt-1 text-xs text-danger">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground">Role</label>
            <select {...register("role")} className={inputCls}>
              <option value="admin">Admin</option>
              <option value="hr">HR</option>
              <option value="manager">Manager</option>
              <option value="employee">Employee</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground">
              Link to Employee 360 profile (optional)
            </label>
            <select {...register("employeeId")} className={inputCls}>
              <option value="">Not linked</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.fullName} ({e.employeeCode})
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2 text-xs text-foreground">
            <input
              type="checkbox"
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
              {editingUser ? "Save changes" : "Send invite"}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null);
        }}
        title="Delete workspace account?"
        description={`Remove ${confirmDelete?.email ?? ""} from Users & Access. Their Employee 360 profile will remain intact.`}
        confirmLabel="Delete account"
        variant="danger"
        loading={deleteUser.isPending}
        onConfirm={async () => {
          if (!confirmDelete) return;
          await deleteUser.mutateAsync(confirmDelete.id);
          setConfirmDelete(null);
        }}
      />
    </div>
  );
}
