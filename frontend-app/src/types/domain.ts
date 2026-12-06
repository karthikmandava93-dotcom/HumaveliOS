export type UserRole = "admin" | "hr" | "manager" | "employee";

export type EmployeeStatus =
  | "Onboarding"
  | "Active"
  | "On Leave"
  | "Offboarding"
  | "Exited";

export const ALLOWED_STATUS_TRANSITIONS: Record<EmployeeStatus, EmployeeStatus[]> = {
  Onboarding: ["Active", "Exited"],
  Active: ["On Leave", "Offboarding"],
  "On Leave": ["Active", "Offboarding"],
  Offboarding: ["Active", "Exited"],
  Exited: [],
};

export const DEPARTMENTS = [
  "Engineering",
  "Product",
  "Design",
  "People & Ops",
  "Sales",
] as const;

export const LOCATIONS = ["Bengaluru", "Pune", "Hyderabad"] as const;

export const EMPLOYMENT_TYPES = [
  "Full-Time",
  "Part-Time",
  "Contract",
  "Intern",
] as const;

export const DESIGNATIONS = [
  "VP of Engineering",
  "Engineering Manager",
  "Staff Engineer",
  "Senior Backend Engineer",
  "Frontend Engineer",
  "QA Engineer",
  "Head of Product",
  "Senior Product Manager",
  "Product Manager",
  "Lead Product Designer",
  "Product Designer",
  "Head of People",
  "People Operations Partner",
  "Talent Acquisition Lead",
  "VP of Sales",
  "Account Executive",
  "Customer Success Manager",
  "Engineering Intern",
] as const;

export type Department = (typeof DEPARTMENTS)[number];
export type WorkLocation = (typeof LOCATIONS)[number];
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];
export type Designation = (typeof DESIGNATIONS)[number];

export type CandidateStage =
  | "Applied"
  | "Screening"
  | "Interview"
  | "Offer"
  | "Hired"
  | "Rejected"
  | "Withdrawn";

export type GoalStatus = "Not Started" | "In Progress" | "Completed" | "On Hold";
export type GoalPriority = "Low" | "Medium" | "High";

export type FindingStatus = "Open" | "In Progress" | "Resolved" | "Dismissed";
export type FindingSeverity = "Low" | "Medium" | "High" | "Critical";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  employeeId: string | null;
  employeeCode?: string | null;
  avatarInitials: string;
}

export interface EmployeeDocument {
  id: string;
  title: string;
  category: "Contract" | "Policy" | "Tax" | "Review";
  uploadedAt: string;
  sizeLabel: string;
}

export interface EmployeeTimelineEvent {
  id: string;
  date: string;
  title: string;
  description: string;
  actor: string;
}

export interface Employee {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  department: string;
  designation: string;
  employmentType: EmploymentType;
  location: string;
  managerId: string | null;
  managerName: string | null;
  status: EmployeeStatus;
  dateOfJoining: string;
  exitDate: string | null;
  exitReason: string | null;
  performanceScore: number | null; // null = Not rated (never 0)
  compensationBand: string | null;
  baseSalaryInr: number | null;
  skills: string[];
  documents?: EmployeeDocument[];
  timeline?: EmployeeTimelineEvent[];
}

export interface WorkspaceUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  employeeId: string | null;
  employeeCode?: string | null;
  active: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface Candidate {
  id: string;
  fullName: string;
  email: string;
  roleTitle: string;
  department: string;
  location: string;
  stage: CandidateStage;
  source: "LinkedIn" | "Referral" | "Careers Page" | "Agency" | "GitHub";
  appliedAt: string;
  updatedAt: string;
  resumeUrl: string | null;
  score: number | null;
  notes: string;
}

export interface PerformanceGoal {
  id: string;
  employeeId: string;
  employeeName: string;
  department: string;
  title: string;
  category: "Delivery" | "Quality" | "Customer" | "Growth" | "Operations";
  cycle: string;
  priority: GoalPriority;
  progress: number;
  status: GoalStatus;
  dueDate: string;
  updatedAt: string;
}

export interface FrictionFinding {
  id: string;
  title: string;
  category: "Performance" | "Onboarding" | "Recruitment" | "Data Quality";
  severity: FindingSeverity;
  status: FindingStatus;
  evidence: string;
  recommendedAction: string;
  ruleId: string;
  ownerEmail: string | null;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorEmail: string;
  actorRole?: string | null;
  result?: string;
  action: string;
  module:
    | "Employees"
    | "Users & Access"
    | "Recruitment"
    | "Performance"
    | "Friction Radar"
    | "Onboarding"
    | "Lifecycle"
    | "Settings";
  target: string;
  summary: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  ipAddress: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  description: string;
  href: string;
  createdAt: string;
  read: boolean;
  tone: "info" | "warning" | "danger" | "success";
}


