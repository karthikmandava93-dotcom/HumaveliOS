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

export type EmploymentType = "Full-Time" | "Part-Time" | "Contract" | "Intern";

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
  avatarInitials: string;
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
  performanceScore: number | null;
  compensationBand: string | null;
  skills: string[];
}

export interface Candidate {
  id: string;
  fullName: string;
  email: string;
  roleTitle: string;
  department: string;
  location: string;
  stage: CandidateStage;
  source: string;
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
  category: string;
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

export interface NotificationItem {
  id: string;
  title: string;
  description: string;
  href: string;
  createdAt: string;
  read: boolean;
  tone: "info" | "warning" | "danger" | "success";
}
