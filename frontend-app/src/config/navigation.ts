import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  Users,
  BarChart3,
  Radar,
  Sparkles,
  Briefcase,
  Target,
  RefreshCw,
  ShieldCheck,
  ScrollText,
  Settings,
} from "lucide-react";
import type { UserRole } from "@/types/domain";

export interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  group: "Workspace" | "Talent" | "Admin";
  roles: UserRole[];
  description: string;
  primaryAction?: {
    label: string;
    eventName: string;
  };
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: "overview",
    label: "Overview",
    href: "/app",
    icon: LayoutDashboard,
    group: "Workspace",
    roles: ["admin", "hr", "manager", "employee"],
    description: "Workforce health, upcoming milestones, and items needing attention",
  },
  {
    id: "employees",
    label: "Employees 360",
    href: "/app/employees",
    icon: Users,
    group: "Workspace",
    roles: ["admin", "hr", "manager"],
    description: "Directory, org chart, profiles, and bulk roster actions",
    primaryAction: { label: "Add employee", eventName: "humavelios:add-employee" },
  },
  {
    id: "analytics",
    label: "People Analytics",
    href: "/app/analytics",
    icon: BarChart3,
    group: "Workspace",
    roles: ["admin", "hr", "manager"],
    description: "Headcount trends, retention, tenure, and workforce composition",
    primaryAction: { label: "Export report", eventName: "humavelios:export-analytics" },
  },
  {
    id: "friction-radar",
    label: "Friction Radar",
    href: "/app/friction-radar",
    icon: Radar,
    group: "Workspace",
    roles: ["admin", "hr", "manager"],
    description: "Prioritized operational risk signals across goals, hiring, and onboarding",
  },
  {
    id: "recruitment",
    label: "Recruitment & ATS",
    href: "/app/recruitment",
    icon: Briefcase,
    group: "Talent",
    roles: ["admin", "hr"],
    description: "Kanban hiring pipeline, scorecards, and funnel conversion",
    primaryAction: { label: "Add candidate", eventName: "humavelios:add-candidate" },
  },
  {
    id: "onboarding",
    label: "AI Onboarding",
    href: "/app/onboarding",
    icon: Sparkles,
    group: "Talent",
    roles: ["admin", "hr", "manager"],
    description: "30-60-90 day role-tailored onboarding plans and task checklists",
    primaryAction: { label: "Generate plan", eventName: "humavelios:generate-onboarding" },
  },
  {
    id: "performance",
    label: "Performance & Goals",
    href: "/app/performance",
    icon: Target,
    group: "Talent",
    roles: ["admin", "hr", "manager", "employee"],
    description: "OKRs, check-ins, review cycles, and rating distribution",
    primaryAction: { label: "Create goal", eventName: "humavelios:create-goal" },
  },
  {
    id: "lifecycle",
    label: "Lifecycle & Exits",
    href: "/app/lifecycle",
    icon: RefreshCw,
    group: "Talent",
    roles: ["admin", "hr"],
    description: "Status transitions, offboarding checklists, and exit interviews",
  },
  {
    id: "users",
    label: "Users & Access",
    href: "/app/users",
    icon: ShieldCheck,
    group: "Admin",
    roles: ["admin"],
    description: "Workspace accounts, role permissions, and employee linking",
    primaryAction: { label: "Invite user", eventName: "humavelios:invite-user" },
  },
  {
    id: "activity-logs",
    label: "Activity Logs",
    href: "/app/activity-logs",
    icon: ScrollText,
    group: "Admin",
    roles: ["admin"],
    description: "Read-only audit trail for authentication and workspace mutations",
    primaryAction: { label: "Export CSV", eventName: "humavelios:export-audit" },
  },
  {
    id: "settings",
    label: "Settings",
    href: "/app/settings",
    icon: Settings,
    group: "Admin",
    roles: ["admin", "hr", "manager", "employee"],
    description: "Company profile, departments, locations, and preferences",
  },
];

export const NAV_GROUPS: Array<"Workspace" | "Talent" | "Admin"> = [
  "Workspace",
  "Talent",
  "Admin",
];

export function getNavItemForPath(pathname: string): NavItem {
  const exact = NAV_ITEMS.find((item) => item.href === pathname);
  if (exact) return exact;
  const nested = NAV_ITEMS.find(
    (item) => item.href !== "/app" && pathname.startsWith(item.href)
  );
  return nested ?? NAV_ITEMS[0];
}
