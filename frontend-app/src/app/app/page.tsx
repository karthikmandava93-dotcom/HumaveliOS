"use client";

import {
  FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";


/* ============================================================
   API URL
   ============================================================ */

const AUTH_TOKEN_KEY = "peopleos_access_token";
const AUTH_USER_KEY = "peopleos_auth_user";

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ||
  (
    process.env.NODE_ENV === "development"
      ? "http://127.0.0.1:8000"
      : "https://peopleos-7c5b.onrender.com"
  )
).replace(/\/+$/, "");


/* ============================================================
   TYPES
   ============================================================ */

type Employee = {
  id: number;
  employee_id: string;
  full_name: string;
  email: string;
  department: string;
  designation: string;
  employment_type: string;
  date_of_joining: string;
  status: string;
  location: string | null;
  manager: string | null;
  performance_score: number | null;
  skills: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};


type Analytics = {
  total_employees: number;
  active_employees: number;
  inactive_employees: number;
  status_active: number;
  status_inactive: number;
  active_rate: number;
  average_performance_score: number | null;
  performance_scored_count: number;
  performance_coverage: number;
  average_tenure_months: number | null;
  recent_joiners_90_days: number;
  monthly_hiring_trend: Array<{
    month: string;
    label: string;
    count: number;
  }>;
  tenure_distribution: Record<string, number>;
  performance_distribution: Record<string, number>;
  data_quality: Record<string, number>;
  insights: Array<{
    type: "info" | "attention";
    title: string;
    message: string;
  }>;
  department_breakdown: Record<
    string,
    number
  >;
  employment_type_breakdown: Record<
    string,
    number
  >;
  location_breakdown: Record<
    string,
    number
  >;
  recruitment: RecruitmentAnalytics;
  lifecycle: LifecycleAnalytics;
};

type LifecycleAnalytics = {
  total_employees: number;
  recorded_lifecycle_records: number;
  recorded_exits: number;
  recent_exits_90_days: number;
  recent_joiners_90_days: number;
  status_breakdown: Record<string, number>;
  exit_reason_breakdown: Record<string, number>;
  monthly_exits: Array<{ month: string; label: string; count: number }>;
  unrecorded_inactive: number;
  average_tenure_at_exit_months: number | null;
  exit_reason_coverage: number;
  exit_department_breakdown: Record<string, number>;
  exit_location_breakdown: Record<string, number>;
  insights: Array<{ type: "info" | "attention"; title: string; message: string }>;
  retention_insights: Array<{ type: "info" | "attention"; title: string; message: string }>;
  attrition_note: string;
};


type RecruitmentAnalytics = {
  total_candidates: number;
  open_pipeline: number;
  hired_candidates: number;
  rejected_candidates: number;
  withdrawn_candidates: number;
  hire_conversion_rate: number;
  average_time_to_hire_days: number | null;
  recent_hires_90_days: number;
  stage_breakdown: Record<string, number>;
  source_breakdown: Record<string, number>;
  department_breakdown: Record<string, number>;
  monthly_applications: Array<{ month: string; label: string; count: number }>;
  funnel_intelligence: {
    eligible_candidate_count: number;
    excluded_dispositions: Record<string, number>;
    stage_reach: Record<string, number>;
    stage_conversion: Record<string, number | null>;
    largest_drop: {
      from_stage: string;
      to_stage: string;
      from_count: number;
      to_count: number;
      drop_count: number;
      drop_rate: number;
    } | null;
    source_effectiveness: Record<string, { candidates: number; hires: number; hire_rate: number }>;
    insights: Array<{ type: "info" | "attention"; title: string; message: string }>;
  };
};

type Candidate = {
  id: number;
  candidate_id: string;
  full_name: string;
  email: string;
  role: string;
  department: string;
  source: string;
  stage: string;
  applied_date: string;
  interview_date: string | null;
  offer_date: string | null;
  hired_date: string | null;
  recruiter: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

type AppUser = {
  id: number;
  email: string;
  role: string;
  is_active: boolean;
  employee_id: number | null;
  employee_name: string | null;
  created_at: string;
  updated_at: string;
};

type AuditLog = {
  id: number;
  actor_user_id: number | null;
  actor_email: string;
  action: string;
  module: string;
  target_type: string | null;
  target_id: string | null;
  details: string | null;
  created_at: string;
};
type PerformanceGoal = {
  id: number;
  employee_id: number;
  title: string;
  description: string | null;
  category: string;
  cycle: string;
  due_date: string | null;
  progress: number;
  status: string;
  priority: string;
  created_by_user_id: number | null;
  created_at: string;
  updated_at: string;
};
type GoalForm = {
  employee_id: string;
  title: string;
  description: string;
  category: string;
  cycle: string;
  due_date: string;
  progress: string;
  status: string;
  priority: string;
};

const GOAL_STATUSES = [
  "Not Started",
  "In Progress",
  "Completed",
  "On Hold",
];

const GOAL_PRIORITIES = [
  "Low",
  "Medium",
  "High",
];

const EMPTY_GOAL_FORM: GoalForm = {
  employee_id: "",
  title: "",
  description: "",
  category: "General",
  cycle: "2026",
  due_date: "",
  progress: "0",
  status: "Not Started",
  priority: "Medium",
};

type UserForm = {
  email: string;
  password: string;
  role: string;
  employee_id: string;
};

const USER_ROLES = ["admin", "hr", "manager", "employee"] as const;

const EMPTY_USER_FORM: UserForm = {
  email: "",
  password: "",
  role: "employee",
  employee_id: "",
};

type CandidateForm = {
  candidate_id: string;
  full_name: string;
  email: string;
  role: string;
  department: string;
  source: string;
  stage: string;
  applied_date: string;
  interview_date: string;
  offer_date: string;
  hired_date: string;
  recruiter: string;
  notes: string;
};

type ImportCandidate = {
  candidate_id: string;
  full_name: string;
  email: string;
  role: string;
  department: string;
  source: string;
  stage: string;
  applied_date: string;
  interview_date: string | null;
  offer_date: string | null;
  hired_date: string | null;
  recruiter: string | null;
  notes: string | null;
};

type CandidateImportResult = {
  imported: number;
  failed: number;
  errors: string[];
  candidates: Candidate[];
};

const CANDIDATE_STAGES = [
  "Applied",
  "Screening",
  "Interview",
  "Offer",
  "Hired",
  "Rejected",
  "Withdrawn",
];

const EMPTY_CANDIDATE_FORM: CandidateForm = {
  candidate_id: "",
  full_name: "",
  email: "",
  role: "",
  department: "",
  source: "Direct",
  stage: "Applied",
  applied_date: "",
  interview_date: "",
  offer_date: "",
  hired_date: "",
  recruiter: "",
  notes: "",
};


type EmployeeLifecycle = {
  employee_id: number;
  employee_name: string;
  lifecycle_status: string;
  exit_date: string | null;
  exit_reason: string | null;
  exit_notes: string | null;
  has_lifecycle_record: boolean;
  updated_at: string | null;
};

type LifecycleForm = {
  lifecycle_status: string;
  exit_date: string;
  exit_reason: string;
  exit_notes: string;
};

const LIFECYCLE_STATUSES = ["Onboarding", "Active", "On Leave", "Offboarding", "Exited"];
const EXIT_REASONS = ["Resignation", "Termination", "Layoff", "Retirement", "Contract End", "Relocation", "Other"];

const EMPTY_LIFECYCLE_FORM: LifecycleForm = {
  lifecycle_status: "Active",
  exit_date: "",
  exit_reason: "",
  exit_notes: "",
};



type OnboardingTask = {
  id: number;
  plan_id: number;
  phase: "day_30" | "day_60" | "day_90";
  title: string;
  description: string | null;
  category: string;
  due_day: number;
  is_completed: boolean;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

type OnboardingPlan = {
  id: number;
  employee_id: number;
  role_title: string;
  department: string;
  experience_level: string;
  mentor_name: string | null;
  focus_areas: string | null;
  ai_summary: string | null;
  target_date_30: string | null;
  target_date_60: string | null;
  target_date_90: string | null;
  status: string;
  progress: number;
  created_at: string;
  updated_at: string;
  tasks: OnboardingTask[];
  employee_name?: string;
  employee_email?: string;
};

type OnboardingSummary = {
  total_plans: number;
  active_plans: number;
  completed_plans: number;
  average_progress: number;
  on_track_count: number;
  needs_attention_count: number;
  total_tasks_completed: number;
  total_tasks_count: number;
};

type AiOnboardingForm = {
  employee_id: string;
  experience_level: string;
  mentor_name: string;
  focus_areas: string;
  custom_notes: string;
};

type AddTaskForm = {
  phase: "day_30" | "day_60" | "day_90";
  title: string;
  description: string;
  category: string;
  due_day: string;
};

const EMPTY_AI_FORM: AiOnboardingForm = {
  employee_id: "",
  experience_level: "Mid-Level",
  mentor_name: "",
  focus_areas: "",
  custom_notes: "",
};

const EMPTY_ADD_TASK_FORM: AddTaskForm = {
  phase: "day_30",
  title: "",
  description: "",
  category: "Technical",
  due_day: "30",
};

const ONBOARDING_CATEGORIES = [
  "Setup",
  "Culture",
  "Technical",
  "Milestone",
  "Compliance",
  "Mentorship",
];


type EmployeeForm = {
  employee_id: string;
  full_name: string;
  email: string;
  department: string;
  designation: string;
  employment_type: string;
  date_of_joining: string;
  status: string;
  location: string;
  manager: string;
  performance_score: string;
  skills: string;
  is_active: boolean;
};


/* ============================================================
   EMPTY FORM
   ============================================================ */

const EMPTY_FORM: EmployeeForm = {
  employee_id: "",
  full_name: "",
  email: "",
  department: "",
  designation: "",
  employment_type: "Full-time",
  date_of_joining: "",
  status: "Active",
  location: "",
  manager: "",
  performance_score: "",
  skills: "",
  is_active: true,
};


/* ============================================================
   DISPLAY HELPERS
   ============================================================ */

const PLACEHOLDER_TEXTS = new Set([
  "string",
  "null",
  "none",
  "n/a",
  "na",
  "-",
  "—",
]);

function displayText(
  value: string | null | undefined,
  fallback = "Not provided"
) {
  if (value === null || value === undefined) {
    return fallback;
  }

  const cleaned = value.trim();
  if (!cleaned || PLACEHOLDER_TEXTS.has(cleaned.toLowerCase())) {
    return fallback;
  }

  return cleaned;
}

function displayPerformance(score: number | null | undefined) {
  return score === null || score === undefined
    ? "Not scored"
    : `${score}`;
}


/* ============================================================
   API HELPER
   ============================================================ */

async function apiRequest<T>(
  path: string,
  options?: RequestInit
): Promise<T> {

  const controller = new AbortController();
  const timeoutId =
    typeof window !== "undefined"
      ? window.setTimeout(() => controller.abort(), 15000)
      : null;

  let response: Response;
  try {
    response = await fetch(
      `${API_URL}${path}`,
      {
        ...options,
        signal: options?.signal ?? controller.signal,
        cache: "no-store",
        headers: {
          Accept: "application/json",
          ...(typeof window !== "undefined" && localStorage.getItem(AUTH_TOKEN_KEY)
            ? { Authorization: `Bearer ${localStorage.getItem(AUTH_TOKEN_KEY)}` }
            : {}),
          ...(options?.headers || {}),
        },
      }
    );
  } catch (err) {
    if (timeoutId !== null) window.clearTimeout(timeoutId);
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error(`Request to ${path} timed out after 15s.`);
    }
    throw err;
  } finally {
    if (timeoutId !== null) window.clearTimeout(timeoutId);
  }

  if (response.status === 401 && typeof window !== "undefined") {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
    document.cookie = "humavelios_session=; Path=/; Max-Age=0; SameSite=Lax";
    window.location.replace("/login");
    throw new Error("Session expired. Redirecting to login...");
  }


  let data: unknown = null;


  try {
    data = await response.json();
  } catch {
    data = null;
  }


  if (response.status === 401 && typeof window !== "undefined") {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
    document.cookie = "humavelios_session=; Path=/; Max-Age=0; SameSite=Lax";
    window.location.href = "/login";
    throw new Error("Your session has expired. Please sign in again.");
  }


  if (!response.ok) {

    if (
      typeof data === "object" &&
      data !== null &&
      "detail" in data
    ) {
      throw new Error(
        String(
          (
            data as {
              detail: unknown;
            }
          ).detail
        )
      );
    }


    throw new Error(
      `HumaveliOS API returned ${response.status}`
    );
  }


  return data as T;
}


/* ============================================================
   CSV IMPORT HELPERS
   ============================================================ */

const IMPORT_HEADERS = [
  "candidate_id",
  "full_name",
  "email",
  "role",
  "department",
  "source",
  "stage",
  "applied_date",
  "interview_date",
  "offer_date",
  "hired_date",
  "recruiter",
  "notes",
];

function parseCsvLine(line: string) {
  const values: string[] = [];
  let current = "";
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      values.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }

  values.push(current.trim());
  return values;
}

function parseCandidateCsv(text: string) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim() !== "");
  if (lines.length < 2) {
    throw new Error("CSV must contain a header row and at least one candidate row.");
  }

  const header = parseCsvLine(lines[0]).map((value) => value.toLowerCase().trim());
  const headerIndex = new Map(header.map((value, index) => [value, index]));
  const missingHeaders = IMPORT_HEADERS.filter((value) => !headerIndex.has(value));
  if (missingHeaders.length) {
    throw new Error(`Missing CSV columns: ${missingHeaders.join(", ")}`);
  }

  const validRows: ImportCandidate[] = [];
  const errors: string[] = [];
  const seenIds = new Set<string>();
  const seenEmails = new Set<string>();

  const read = (values: string[], key: string) => values[headerIndex.get(key) ?? -1]?.trim() ?? "";
  const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

  lines.slice(1).forEach((line, rowOffset) => {
    const rowNumber = rowOffset + 2;
    const values = parseCsvLine(line);
    const candidateId = read(values, "candidate_id");
    const fullName = read(values, "full_name");
    const email = read(values, "email").toLowerCase();
    const role = read(values, "role");
    const department = read(values, "department");
    const source = read(values, "source") || "Direct";
    const stage = read(values, "stage") || "Applied";
    const appliedDate = read(values, "applied_date");
    const interviewDate = read(values, "interview_date");
    const offerDate = read(values, "offer_date");
    const hiredDate = read(values, "hired_date");
    const recruiter = read(values, "recruiter");
    const notes = read(values, "notes");

    const rowErrors: string[] = [];
    if (!candidateId || !fullName || !email || !role || !department || !appliedDate) {
      rowErrors.push("required field missing");
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      rowErrors.push("invalid email");
    }
    if (appliedDate && !validDate(appliedDate)) rowErrors.push("applied_date must be YYYY-MM-DD");
    for (const [label, value] of [["interview_date", interviewDate], ["offer_date", offerDate], ["hired_date", hiredDate]] as const) {
      if (value && !validDate(value)) rowErrors.push(`${label} must be YYYY-MM-DD`);
    }
    if (hiredDate && appliedDate && validDate(hiredDate) && validDate(appliedDate) && hiredDate < appliedDate) {
      rowErrors.push("hired_date cannot be before applied_date");
    }
    if (!CANDIDATE_STAGES.includes(stage)) rowErrors.push(`invalid stage: ${stage}`);
    if (candidateId && seenIds.has(candidateId)) rowErrors.push("duplicate candidate_id in file");
    if (email && seenEmails.has(email)) rowErrors.push("duplicate email in file");

    if (rowErrors.length) {
      errors.push(`Row ${rowNumber}: ${rowErrors.join("; ")}`);
      return;
    }

    seenIds.add(candidateId);
    seenEmails.add(email);
    validRows.push({
      candidate_id: candidateId,
      full_name: fullName,
      email,
      role,
      department,
      source,
      stage,
      applied_date: appliedDate,
      interview_date: interviewDate || null,
      offer_date: offerDate || null,
      hired_date: hiredDate || null,
      recruiter: recruiter || null,
      notes: notes || null,
    });
  });

  return { validRows, errors };
}

function downloadCandidateTemplate() {
  const csv = `${IMPORT_HEADERS.join(",")}\n`;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "humavelios-candidate-import-template.csv";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}



function NavIcon({ name }: { name: string }) {
  switch (name) {
    case "overview":
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect width="7" height="9" x="3" y="3" rx="1" />
          <rect width="7" height="5" x="14" y="3" rx="1" />
          <rect width="7" height="9" x="14" y="12" rx="1" />
          <rect width="7" height="5" x="3" y="16" rx="1" />
        </svg>
      );
    case "employees":
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case "analytics":
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 3v18h18" />
          <path d="m19 9-5 5-4-4-3 3" />
        </svg>
      );
    case "onboarding":
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
          <path d="M5 3v4" />
          <path d="M19 17v4" />
          <path d="M3 5h4" />
          <path d="M17 19h4" />
        </svg>
      );
    case "recruitment":
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
          <rect width="20" height="14" x="2" y="6" rx="2" />
        </svg>
      );
    case "goals":
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" />
          <circle cx="12" cy="12" r="6" />
          <circle cx="12" cy="12" r="2" />
        </svg>
      );
    case "lifecycle":
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
          <path d="M3 3v5h5" />
          <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
          <path d="M16 21h5v-5" />
        </svg>
      );
    case "users":
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect width="18" height="18" x="3" y="3" rx="2" />
          <path d="M9 17v-4" />
          <path d="M12 17v-8" />
          <path d="M15 17v-2" />
        </svg>
      );
    case "friction":
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 3" />
        </svg>
      );
    case "audit":
      return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" y1="13" x2="8" y2="13" />
          <line x1="16" y1="17" x2="8" y2="17" />
          <polyline points="10 9 9 9 8 9" />
        </svg>
      );
    default:
      return null;
  }
}

const NAV_GROUPS = [
  {
    group: "CORE WORKSPACE",
    items: [
      { id: "overview", label: "Overview", icon: "overview", description: "Executive workforce summary & live indicators" },
      { id: "employees", label: "Employees 360", icon: "employees", description: "Workforce directory, profiles & org hierarchy" },
      { id: "analytics", label: "People Analytics", icon: "analytics", description: "Workforce trends, tenure & performance distributions" },
      { id: "friction", label: "Friction Radar", icon: "friction", description: "People Friction Radar across onboarding, recruitment & goals" },
    ],
  },
  {
    group: "TALENT & PERFORMANCE",
    items: [
      { id: "onboarding", label: "AI Onboarding", icon: "onboarding", description: "Hyper-personalized 30-60-90 day journeys", badge: "AI 2.0" },
      { id: "recruitment", label: "Recruitment & ATS", icon: "recruitment", description: "Candidate pipeline, stages & hiring funnel" },
      { id: "goals", label: "Performance & Goals", icon: "goals", description: "Employee OKRs, performance tracking & cycles" },
      { id: "lifecycle", label: "Lifecycle & Exits", icon: "lifecycle", description: "Employee status transitions & retention analytics" },
    ],
  },
  {
    group: "ADMINISTRATION",
    items: [
      { id: "users", label: "Users & Access", icon: "users", description: "Manage system accounts, roles & security permissions" },
      { id: "audit", label: "Activity Logs", icon: "audit", description: "Audit trail and administrative security logs" },
    ],
  },
] as const;

const NAV_ITEMS = [
  { id: "overview", label: "Overview", icon: "overview", description: "Executive workforce summary & live indicators" },
  { id: "employees", label: "Employees 360", icon: "employees", description: "Workforce directory, profiles & org hierarchy" },
  { id: "analytics", label: "People Analytics", icon: "analytics", description: "Workforce trends, tenure & performance distributions" },
  { id: "onboarding", label: "AI Onboarding", icon: "onboarding", description: "Hyper-personalized 30-60-90 day journeys", badge: "AI 2.0" },
  { id: "recruitment", label: "Recruitment & ATS", icon: "recruitment", description: "Candidate pipeline, stages & hiring funnel" },
  { id: "goals", label: "Performance & Goals", icon: "goals", description: "Employee OKRs, performance tracking & cycles" },
  { id: "lifecycle", label: "Lifecycle & Exits", icon: "lifecycle", description: "Employee status transitions & retention analytics" },
  { id: "users", label: "Users & Access", icon: "users", description: "Manage system accounts, roles & security permissions" },
  { id: "audit", label: "Activity Logs", icon: "audit", description: "Audit trail and administrative security logs" },
  { id: "friction", label: "Friction Radar", icon: "friction", description: "People Friction Radar across onboarding, recruitment & goals" },
] as const;


type ViewId = (typeof NAV_ITEMS)[number]["id"];

/* ============================================================
   PAGE
   ============================================================ */

import PeopleFrictionRadar from "@/components/PeopleFrictionRadar";

export default function Home() {

  const [
    authReady,
    setAuthReady,
  ] = useState(false);


  const [
    authUser,
    setAuthUser,
  ] = useState<{ email: string; role: string } | null>(null);


  const [
    activeView,
    setActiveView,
  ] = useState<ViewId>("overview");


  const [
    employees,
    setEmployees,
  ] = useState<Employee[]>([]);


  const [
    analytics,
    setAnalytics,
  ] = useState<Analytics | null>(null);


  const [
    loading,
    setLoading,
  ] = useState(true);


  const [
    error,
    setError,
  ] = useState("");


  const [
    search,
    setSearch,
  ] = useState("");


  const [
    departmentFilter,
    setDepartmentFilter,
  ] = useState("All");


  const [
    statusFilter,
    setStatusFilter,
  ] = useState("All");


  const [
    showModal,
    setShowModal,
  ] = useState(false);


  const [
    editingEmployee,
    setEditingEmployee,
  ] = useState<Employee | null>(null);


  const [
    form,
    setForm,
  ] = useState<EmployeeForm>(
    EMPTY_FORM
  );


  const [
    formError,
    setFormError,
  ] = useState("");


  const [
    saving,
    setSaving,
  ] = useState(false);


  const [
    deletingId,
    setDeletingId,
  ] = useState<number | null>(null);


  const [
    viewingEmployee,
    setViewingEmployee,
  ] = useState<Employee | null>(null);

  const [
    viewingLifecycle,
    setViewingLifecycle,
  ] = useState<EmployeeLifecycle | null>(null);

  const [
    lifecycleLoading,
    setLifecycleLoading,
  ] = useState(false);

  const [
    showLifecycleModal,
    setShowLifecycleModal,
  ] = useState(false);

  const [
    lifecycleForm,
    setLifecycleForm,
  ] = useState<LifecycleForm>({ ...EMPTY_LIFECYCLE_FORM });

  const [
    lifecycleError,
    setLifecycleError,
  ] = useState("");

  const [
    lifecycleSaving,
    setLifecycleSaving,
  ] = useState(false);

  const [
    candidates,
    setCandidates,
  ] = useState<Candidate[]>([]);
  const [
    goals,
    setGoals,
  ] = useState<PerformanceGoal[]>([]);

  
  const [
    sidebarCollapsed,
    setSidebarCollapsed,
  ] = useState(false);
  const [
    onboardingCategoryFilter,
    setOnboardingCategoryFilter,
  ] = useState<string>("All");
  const [
    copiedRoadmap,
    setCopiedRoadmap,
  ] = useState(false);
  const [
    onboardingPlans,
    setOnboardingPlans,
  ] = useState<OnboardingPlan[]>([]);
  const [
    onboardingSummary,
    setOnboardingSummary,
  ] = useState<OnboardingSummary | null>(null);
  const [
    onboardingLoading,
    setOnboardingLoading,
  ] = useState(false);
  const [
    onboardingError,
    setOnboardingError,
  ] = useState("");
  const [
    selectedPlanId,
    setSelectedPlanId,
  ] = useState<number | null>(null);
  const [
    activePhaseTab,
    setActivePhaseTab,
  ] = useState<"day_30" | "day_60" | "day_90">("day_30");
  const [
    showAiGenerateModal,
    setShowAiGenerateModal,
  ] = useState(false);
  const [
    generatingAi,
    setGeneratingAi,
  ] = useState(false);
  const [
    aiForm,
    setAiForm,
  ] = useState<AiOnboardingForm>({ ...EMPTY_AI_FORM });
  const [
    aiFormError,
    setAiFormError,
  ] = useState("");
  const [
    showAddTaskModal,
    setShowAddTaskModal,
  ] = useState(false);
  const [
    taskForm,
    setTaskForm,
  ] = useState<AddTaskForm>({ ...EMPTY_ADD_TASK_FORM });
  const [
    taskFormError,
    setTaskFormError,
  ] = useState("");
  const [
    taskSaving,
    setTaskSaving,
  ] = useState(false);
  const [
    onboardingSearch,
    setOnboardingSearch,
  ] = useState("");
  const [
    onboardingStatusFilter,
    setOnboardingStatusFilter,
  ] = useState("All");

  const [
    goalsLoading,
    setGoalsLoading,
  ] = useState(false);

  const [
    goalsError,
    setGoalsError,
  ] = useState("");

  const [
    showGoalModal,
    setShowGoalModal,
  ] = useState(false);

  const [
    goalForm,
    setGoalForm,
  ] = useState<GoalForm>({
    ...EMPTY_GOAL_FORM,
  });

  const [
    goalSaving,
    setGoalSaving,
  ] = useState(false);

  const [
    goalFormError,
    setGoalFormError,
  ] = useState("");

  const [
    goalUpdatingId,
    setGoalUpdatingId,
  ] = useState<number | null>(null);

  const [
    editingGoal,
    setEditingGoal,
  ] = useState<PerformanceGoal | null>(null);

  const [
    deletingGoalId,
    setDeletingGoalId,
  ] = useState<number | null>(null);
const [
  users,
  setUsers,
] = useState<AppUser[]>([]);


  const [
    auditLogs,
    setAuditLogs,
  ] = useState<AuditLog[]>([]);

  const [
    auditLoading,
    setAuditLoading,
  ] = useState(false);

  const [
    auditError,
    setAuditError,
  ] = useState("");

  const [
    auditSearch,
    setAuditSearch,
  ] = useState("");

  const [
    auditActionFilter,
    setAuditActionFilter,
  ] = useState("All");

  const [
    auditModuleFilter,
    setAuditModuleFilter,
  ] = useState("All");

  const [
    auditPage,
    setAuditPage,
  ] = useState(1);

  const AUDIT_PAGE_SIZE = 10;

  const [
    showUserModal,
    setShowUserModal,
  ] = useState(false);

  const [
    userForm,
    setUserForm,
  ] = useState<UserForm>({ ...EMPTY_USER_FORM });

  const [
    userError,
    setUserError,
  ] = useState("");

  const [
    userSaving,
    setUserSaving,
  ] = useState(false);

  const [
    userDeletingId,
    setUserDeletingId,
  ] = useState<number | null>(null);

  const [
    showCandidateModal,
    setShowCandidateModal,
  ] = useState(false);

  const [
    editingCandidate,
    setEditingCandidate,
  ] = useState<Candidate | null>(null);

  const [
    candidateForm,
    setCandidateForm,
  ] = useState<CandidateForm>(EMPTY_CANDIDATE_FORM);

  const [
    candidateError,
    setCandidateError,
  ] = useState("");

  const [
    candidateSaving,
    setCandidateSaving,
  ] = useState(false);

  const [
    deletingCandidateId,
    setDeletingCandidateId,
  ] = useState<number | null>(null);

  const candidateFileInputRef = useRef<HTMLInputElement | null>(null);

  const [
    showImportModal,
    setShowImportModal,
  ] = useState(false);

  const [
    importRows,
    setImportRows,
  ] = useState<ImportCandidate[]>([]);

  const [
    importErrors,
    setImportErrors,
  ] = useState<string[]>([]);

  const [
    importSaving,
    setImportSaving,
  ] = useState(false);

  const [
    importMessage,
    setImportMessage,
  ] = useState("");


  /* ==========================================================
     LOAD DASHBOARD
     ========================================================== */

  async function loadDashboard(role = authUser?.role || "admin") {
    try {
      setLoading(true);
      setError("");

      const [employeeData, analyticsData, candidatesData, usersData] = await Promise.all([
        apiRequest<Employee[]>("/employees?skip=0&limit=100"),
        apiRequest<Analytics>("/analytics/summary"),
        role === "admin" || role === "hr"
          ? apiRequest<Candidate[]>("/candidates?skip=0&limit=100")
          : Promise.resolve([] as Candidate[]),
        role === "admin"
          ? apiRequest<AppUser[]>("/users")
          : Promise.resolve([] as AppUser[]),
      ]);
      setEmployees(employeeData);
      setAnalytics(analyticsData);
      setCandidates(candidatesData);
      setUsers(usersData);
      if (role !== "admin") {
        setAuditLogs([]);
      }
      void loadGoals();
    } catch (err) {
      console.error("HumaveliOS API error:", err);
      setError(err instanceof Error ? `${err.message} — API: ${API_URL}` : `Unable to connect to HumaveliOS API — API: ${API_URL}`);
    } finally {
      setLoading(false);
    }
  }

  async function loadAuditLogs() {
    if (authUser?.role !== "admin") {
      setAuditLogs([]);
      return;
    }

    try {
      setAuditLoading(true);
      setAuditError("");
      const logs = await apiRequest<AuditLog[]>("/audit-logs?skip=0&limit=200");
      setAuditLogs(logs);
    } catch (err) {
      setAuditError(
        err instanceof Error ? err.message : "Unable to load activity logs."
      );
    } finally {
      setAuditLoading(false);
    }
  }
      
  
  function copyRoadmapToClipboard() {
    if (!selectedPlan) return;
    const lines = [
      `# 🚀 30-60-90 Day Onboarding Roadmap for ${selectedPlan.employee_name || "Employee"} (${selectedPlan.role_title} - ${selectedPlan.department})`,
      `**Level:** ${selectedPlan.experience_level} | **Mentor:** ${selectedPlan.mentor_name || "Assigned Mentor"} | **Progress:** ${selectedPlan.progress}%`,
      "",
      `### 🤖 AI Adaptation Rationale:`,
      `> ${selectedPlan.ai_summary || "Tailored milestone journey"}`,
      "",
      "## 📅 Phase 1: Day 1–30 (Foundation & Immersion)",
      ...selectedPlan.tasks.filter(t => t.phase === "day_30").map(t => `- [${t.is_completed ? "x" : " "}] **Day ${t.due_day}: ${t.title}** (${t.category})${t.description ? ` - ${t.description}` : ""}`),
      "",
      "## 📅 Phase 2: Day 31–60 (Autonomy & Integration)",
      ...selectedPlan.tasks.filter(t => t.phase === "day_60").map(t => `- [${t.is_completed ? "x" : " "}] **Day ${t.due_day}: ${t.title}** (${t.category})${t.description ? ` - ${t.description}` : ""}`),
      "",
      "## 📅 Phase 3: Day 61–90 (Impact & Leadership)",
      ...selectedPlan.tasks.filter(t => t.phase === "day_90").map(t => `- [${t.is_completed ? "x" : " "}] **Day ${t.due_day}: ${t.title}** (${t.category})${t.description ? ` - ${t.description}` : ""}`),
    ];
    navigator.clipboard.writeText(lines.join("\n"));
    setCopiedRoadmap(true);
    setTimeout(() => setCopiedRoadmap(false), 2500);
  }

  
  function applyAiArchetype(archetype: string) {
    if (archetype === "staff_eng") {
      setAiForm(prev => ({
        ...prev,
        experience_level: "Lead / Executive",
        focus_areas: "Distributed Systems Architecture, SOC2, Microservices SLA, Tech Talks",
        custom_notes: "Fast-track environment setup to 3 days. Focus on high-autonomy system RFCs and engineering mentorship.",
      }));
    } else if (archetype === "product_designer") {
      setAiForm(prev => ({
        ...prev,
        experience_level: "Senior",
        focus_areas: "Design System Audit, Figma Tokens, Customer Journey Usability, Sprint Kickoffs",
        custom_notes: "Lead cross-functional UX workshops with frontend engineers and run usability studies.",
      }));
    } else if (archetype === "account_exec") {
      setAiForm(prev => ({
        ...prev,
        experience_level: "Mid-Level",
        focus_areas: "CRM Pipeline Routing, Pitch Deck Certification, Competitor Objection Handling",
        custom_notes: "Shadow 8 live discovery calls by Day 15 and deliver mock pitch certification.",
      }));
    } else if (archetype === "people_partner") {
      setAiForm(prev => ({
        ...prev,
        experience_level: "Senior",
        focus_areas: "HRIS Lifecycle, Labor Law Compliance, Pulse Surveys, Retention Analytics",
        custom_notes: "Audit onboarding cohorts, conduct 30-day employee pulse syncs, and improve hiring funnel velocity.",
      }));
    } else if (archetype === "fullstack_dev") {
      setAiForm(prev => ({
        ...prev,
        experience_level: "Mid-Level",
        focus_areas: "Full-Stack Feature Ownership, CI/CD Pipelines, Unit & Integration Tests, PR Reviews",
        custom_notes: "Ship starter production PR by Day 20 and own core service module by Day 60.",
      }));
    }
  }

  async function loadOnboarding() {
    try {
      setOnboardingLoading(true);
      setOnboardingError("");
      const [plansData, summaryData] = await Promise.all([
        apiRequest<OnboardingPlan[]>("/onboarding"),
        apiRequest<OnboardingSummary>("/onboarding/summary"),
      ]);
      setOnboardingPlans(plansData);
      setOnboardingSummary(summaryData);
      if (plansData.length > 0 && !selectedPlanId) {
        setSelectedPlanId(plansData[0].id);
      }
    } catch (err) {
      setOnboardingError(err instanceof Error ? err.message : "Unable to load onboarding data.");
    } finally {
      setOnboardingLoading(false);
    }
  }

  async function handleGenerateAiPlan(e: FormEvent) {
    e.preventDefault();
    if (!aiForm.employee_id) {
      setAiFormError("Please select an employee");
      return;
    }
    try {
      setGeneratingAi(true);
      setAiFormError("");
      const generated = await apiRequest<OnboardingPlan>("/onboarding/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employee_id: parseInt(aiForm.employee_id, 10),
          experience_level: aiForm.experience_level,
          mentor_name: aiForm.mentor_name || undefined,
          focus_areas: aiForm.focus_areas || undefined,
          custom_notes: aiForm.custom_notes || undefined,
        }),
      });
      await loadOnboarding();
      setSelectedPlanId(generated.id);
      setShowAiGenerateModal(false);
      setAiForm({ ...EMPTY_AI_FORM });
    } catch (err) {
      setAiFormError(err instanceof Error ? err.message : "Failed to generate AI onboarding plan");
    } finally {
      setGeneratingAi(false);
    }
  }

  async function handleToggleTask(taskId: number, currentCompleted: boolean) {
    try {
      const updated = await apiRequest<OnboardingTask>(`/onboarding/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_completed: !currentCompleted }),
      });
      setOnboardingPlans((prev) =>
        prev.map((plan) => {
          if (plan.tasks.some((t) => t.id === taskId)) {
            const updatedTasks = plan.tasks.map((t) => (t.id === taskId ? updated : t));
            const completedCount = updatedTasks.filter((t) => t.is_completed).length;
            const progress = Math.round((completedCount / updatedTasks.length) * 100);
            return {
              ...plan,
              tasks: updatedTasks,
              progress,
              status: progress === 100 ? "Completed" : progress > 0 ? "In Progress" : "Not Started",
            };
          }
          return plan;
        })
      );
      const summaryData = await apiRequest<OnboardingSummary>("/onboarding/summary");
      setOnboardingSummary(summaryData);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not update task");
    }
  }

  async function handleAddTask(e: FormEvent) {
    e.preventDefault();
    if (!selectedPlan) return;
    if (!taskForm.title.trim()) {
      setTaskFormError("Task title is required");
      return;
    }
    try {
      setTaskSaving(true);
      setTaskFormError("");
      const created = await apiRequest<OnboardingTask>(`/onboarding/${selectedPlan.employee_id}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phase: taskForm.phase,
          title: taskForm.title.trim(),
          description: taskForm.description.trim() || undefined,
          category: taskForm.category,
          due_day: parseInt(taskForm.due_day, 10) || 30,
        }),
      });
      await loadOnboarding();
      setShowAddTaskModal(false);
      setTaskForm({ ...EMPTY_ADD_TASK_FORM });
    } catch (err) {
      setTaskFormError(err instanceof Error ? err.message : "Failed to add task");
    } finally {
      setTaskSaving(false);
    }
  }

  async function handleDeleteTask(taskId: number) {
    if (!window.confirm("Are you sure you want to delete this onboarding task?")) return;
    try {
      await apiRequest(`/onboarding/tasks/${taskId}`, { method: "DELETE" });
      await loadOnboarding();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to delete task");
    }
  }

  async function handleDeletePlan(planId: number) {
    if (!window.confirm("Are you sure you want to delete this entire onboarding plan?")) return;
    try {
      await apiRequest(`/onboarding/${planId}`, { method: "DELETE" });
      await loadOnboarding();
      setSelectedPlanId(null);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to delete plan");
    }
  }

  async function loadGoals() {
    try {
      setGoalsLoading(true);
      setGoalsError("");

      const data = await apiRequest<PerformanceGoal[]>(
        "/goals"
      );

      setGoals(data);
    } catch (err) {
      setGoalsError(
        err instanceof Error
          ? err.message
          : "Unable to load performance goals."
      );
      setGoals([]);
    } finally {
      setGoalsLoading(false);
    }
  }
  async function loadMyEmployeeProfile() {
    try {
      setLoading(true);
      setError("");
      const profile = await apiRequest<Employee>("/employees/me");
      setEmployees([profile]);
      setAnalytics(null);
      setCandidates([]);
      setUsers([]);
      setAuditLogs([]);
            await loadGoals();    
    } catch (err) {
      setEmployees([]);
      setError(err instanceof Error ? err.message : "Unable to load your employee profile.");
    } finally {
      setLoading(false);
    }
  }


  /* ==========================================================
     INITIAL LOAD
     ========================================================== */

  useEffect(() => {
    if (typeof window === "undefined") return;

    const token = localStorage.getItem(AUTH_TOKEN_KEY);
    const storedUser = localStorage.getItem(AUTH_USER_KEY);

    if (!token) {
      window.location.replace("/login");
      return;
    }

    let parsedUser: { email: string; role: string } | null = null;
    if (storedUser) {
      try {
        parsedUser = JSON.parse(storedUser);
        setAuthUser(parsedUser);
      } catch {
        localStorage.removeItem(AUTH_USER_KEY);
    document.cookie = "humavelios_session=; Path=/; Max-Age=0; SameSite=Lax";
      }
    }

    if (!parsedUser) {
      window.location.replace("/login");
      return;
    }

    setAuthReady(true);
    if (parsedUser.role === "employee") {
      loadMyEmployeeProfile();
    } else {
      loadDashboard(parsedUser.role);
    }
  }, []);


  /* ==========================================================
     DEPARTMENTS
     ========================================================== */

  const departments = useMemo(() => {

    if (!analytics) {
      return [];
    }


    return Object.keys(
      analytics.department_breakdown
    ).sort();

  }, [analytics]);


  /* ==========================================================
     FILTERED EMPLOYEES
     ========================================================== */

  const filteredEmployees = useMemo(() => {

    const query =
      search
        .trim()
        .toLowerCase();


    return employees.filter(
      (employee) => {

        const matchesSearch =
          !query ||
          employee.employee_id
            .toLowerCase()
            .includes(query) ||
          employee.full_name
            .toLowerCase()
            .includes(query) ||
          employee.email
            .toLowerCase()
            .includes(query) ||
          employee.department
            .toLowerCase()
            .includes(query) ||
          employee.designation
            .toLowerCase()
            .includes(query) ||
          (
            employee.skills ?? ""
          )
            .toLowerCase()
            .includes(query);


        const matchesDepartment =
          departmentFilter === "All" ||
          employee.department ===
            departmentFilter;


        const matchesStatus =
          statusFilter === "All" ||
          (
            statusFilter ===
              "Active" &&
            employee.is_active
          ) ||
          (
            statusFilter ===
              "Inactive" &&
            !employee.is_active
          );


        return (
          matchesSearch &&
          matchesDepartment &&
          matchesStatus
        );
      }
    );

  }, [
    employees,
    search,
    departmentFilter,
    statusFilter,
  ]);


  
  const selectedPlan = useMemo(() => {
    if (!selectedPlanId) return onboardingPlans[0] || null;
    return onboardingPlans.find((p) => p.id === selectedPlanId) || onboardingPlans[0] || null;
  }, [selectedPlanId, onboardingPlans]);

  const filteredOnboardingPlans = useMemo(() => {
    return onboardingPlans.filter((plan) => {
      const matchSearch =
        !onboardingSearch ||
        (plan.employee_name && plan.employee_name.toLowerCase().includes(onboardingSearch.toLowerCase())) ||
        plan.role_title.toLowerCase().includes(onboardingSearch.toLowerCase()) ||
        plan.department.toLowerCase().includes(onboardingSearch.toLowerCase());
      const matchStatus = onboardingStatusFilter === "All" || plan.status === onboardingStatusFilter;
      return matchSearch && matchStatus;
    });
  }, [onboardingPlans, onboardingSearch, onboardingStatusFilter]);

  const activePhaseTasks = useMemo(() => {
    if (!selectedPlan) return [];
    return selectedPlan.tasks.filter((t) => t.phase === activePhaseTab && (onboardingCategoryFilter === "All" || t.category === onboardingCategoryFilter));
  }, [selectedPlan, activePhaseTab, onboardingCategoryFilter]);


  /* ==========================================================
     FORM HELPERS
     ========================================================== */

  function setField(
    field: keyof EmployeeForm,
    value: string | boolean
  ) {

    setForm(
      (current) => ({
        ...current,
        [field]: value,
      })
    );
  }


  async function handleLogout() {
    try {
      await apiRequest("/auth/logout", { method: "POST" });
    } catch (err) {
      console.error("Logout activity logging error:", err);
    } finally {
      localStorage.removeItem(AUTH_TOKEN_KEY);
      localStorage.removeItem(AUTH_USER_KEY);
    document.cookie = "humavelios_session=; Path=/; Max-Age=0; SameSite=Lax";
      window.location.href = "/login";
    }
  }


  function calculateTenure(employee: Employee) {
    const joined = new Date(employee.date_of_joining);
    if (Number.isNaN(joined.getTime())) {
      return "Not available";
    }

    const now = new Date();
    let months =
      (now.getFullYear() - joined.getFullYear()) * 12 +
      (now.getMonth() - joined.getMonth());

    if (now.getDate() < joined.getDate()) {
      months -= 1;
    }

    if (months < 0) {
      return "Not available";
    }

    if (months < 12) {
      return `${months} month${months === 1 ? "" : "s"}`;
    }

    const years = Math.floor(months / 12);
    const remainingMonths = months % 12;
    if (!remainingMonths) {
      return `${years} year${years === 1 ? "" : "s"}`;
    }

    return `${years}y ${remainingMonths}m`;
  }


  function formatDate(value: string | null | undefined) {
    if (!value) {
      return "Not provided";
    }

    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      return "Not provided";
    }

    return new Intl.DateTimeFormat("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(parsed);
  }


  function getSkillList(value: string | null | undefined) {
    if (!value) {
      return [];
    }

    return value
      .split(/[,;\n|]+/)
      .map((skill) => skill.trim())
      .filter((skill) =>
        skill && !PLACEHOLDER_TEXTS.has(skill.toLowerCase())
      );
  }


  function getEmployeeCompleteness(employee: Employee) {
    const checks = [
      employee.email,
      employee.department,
      employee.designation,
      employee.employment_type,
      employee.date_of_joining,
      employee.location,
      employee.manager,
      employee.skills,
    ];

    const completed = checks.filter((value) => {
      if (typeof value !== "string") {
        return Boolean(value);
      }

      const cleaned = value.trim();
      return Boolean(cleaned) && !PLACEHOLDER_TEXTS.has(cleaned.toLowerCase());
    }).length;

    return Math.round((completed / checks.length) * 100);
  }


  async function openEmployeeProfile(employee: Employee) {
    setViewingEmployee(employee);
    setViewingLifecycle(null);
    setLifecycleLoading(true);
    setLifecycleError("");

    try {
      const lifecycle = await apiRequest<EmployeeLifecycle>(
        `/employees/${employee.id}/lifecycle`
      );
      setViewingLifecycle(lifecycle);
    } catch (err) {
      setLifecycleError(
        err instanceof Error ? err.message : "Unable to load employee lifecycle."
      );
    } finally {
      setLifecycleLoading(false);
    }
  }


  function closeEmployeeProfile() {
    setViewingEmployee(null);
    setViewingLifecycle(null);
    setLifecycleError("");
  }


  function openLifecycleModal() {
    if (!viewingEmployee) return;
    setLifecycleForm({
      lifecycle_status: viewingLifecycle?.lifecycle_status || (viewingEmployee.is_active ? "Active" : "Exited"),
      exit_date: viewingLifecycle?.exit_date?.slice(0, 10) || "",
      exit_reason: viewingLifecycle?.exit_reason || "",
      exit_notes: viewingLifecycle?.exit_notes || "",
    });
    setLifecycleError("");
    setShowLifecycleModal(true);
  }


  function closeLifecycleModal() {
    if (lifecycleSaving) return;
    setShowLifecycleModal(false);
    setLifecycleError("");
  }


  async function handleLifecycleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!viewingEmployee) return;
    setLifecycleError("");

    if (lifecycleForm.lifecycle_status === "Exited" && !lifecycleForm.exit_date) {
      setLifecycleError("Exit date is required when lifecycle status is Exited.");
      return;
    }

    setLifecycleSaving(true);
    try {
      const saved = await apiRequest<EmployeeLifecycle>(
        `/employees/${viewingEmployee.id}/lifecycle`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lifecycle_status: lifecycleForm.lifecycle_status,
            exit_date: lifecycleForm.lifecycle_status === "Exited" ? lifecycleForm.exit_date : null,
            exit_reason: lifecycleForm.lifecycle_status === "Exited" ? (lifecycleForm.exit_reason || null) : null,
            exit_notes: lifecycleForm.lifecycle_status === "Exited" ? (lifecycleForm.exit_notes || null) : null,
          }),
        }
      );
      setViewingLifecycle(saved);
      await loadDashboard();
      setShowLifecycleModal(false);
    } catch (err) {
      setLifecycleError(
        err instanceof Error ? err.message : "Unable to save lifecycle information."
      );
    } finally {
      setLifecycleSaving(false);
    }
  }
  function openGoalModal() {
    setEditingGoal(null);
    setGoalForm({
      ...EMPTY_GOAL_FORM,
    });

    setGoalFormError("");
    setShowGoalModal(true);
  }

  function closeGoalModal() {
    if (goalSaving) return;

    setShowGoalModal(false);
    setGoalFormError("");
    setEditingGoal(null);
  }

  async function handleGoalSave(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setGoalFormError("");

    if (!goalForm.employee_id) {
      setGoalFormError("Please select an employee.");
      return;
    }

    if (!goalForm.title.trim()) {
      setGoalFormError("Goal title is required.");
      return;
    }

    const progress = Number(goalForm.progress);

    if (
      Number.isNaN(progress) ||
      progress < 0 ||
      progress > 100
    ) {
      setGoalFormError(
        "Progress must be between 0 and 100."
      );
      return;
    }

    if (
      goalForm.status === "Completed" &&
      progress !== 100
    ) {
      setGoalFormError(
        "A completed goal must have 100% progress."
      );
      return;
    }

    setGoalSaving(true);

    try {
      await apiRequest<PerformanceGoal>(
        "/goals",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            employee_id: Number(goalForm.employee_id),
            title: goalForm.title.trim(),
            description:
              goalForm.description.trim() || null,
            category: goalForm.category.trim() || "General",
            cycle: goalForm.cycle.trim() || "2026",
            due_date:
              goalForm.due_date || null,
            progress,
            status: goalForm.status,
            priority: goalForm.priority,
          }),
        }
      );

      await loadGoals();
      setShowGoalModal(false);
      setEditingGoal(null);
      setGoalForm({
        ...EMPTY_GOAL_FORM,
      });
    } catch (err) {
      setGoalFormError(
        err instanceof Error
          ? err.message
          : "Unable to save performance goal."
      );
    } finally {
      setGoalSaving(false);
    }
  }
  function openEditGoalModal(goal: PerformanceGoal) {
    setEditingGoal(goal);

    setGoalForm({
      employee_id: String(goal.employee_id),
      title: goal.title,
      description: goal.description || "",
      category: goal.category,
      cycle: goal.cycle,
      due_date: goal.due_date ? goal.due_date.slice(0, 10) : "",
      progress: String(goal.progress),
      status: goal.status,
      priority: goal.priority,
    });

    setGoalFormError("");
    setShowGoalModal(true);
  }

  async function handleGoalUpdate(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!editingGoal) return;

    setGoalFormError("");

    const progress = Number(goalForm.progress);

    if (Number.isNaN(progress) || progress < 0 || progress > 100) {
      setGoalFormError("Progress must be between 0 and 100.");
      return;
    }

    if (goalForm.status === "Completed" && progress !== 100) {
      setGoalFormError("A completed goal must have 100% progress.");
      return;
    }

    if (!goalForm.title.trim()) {
      setGoalFormError("Goal title is required.");
      return;
    }

    setGoalSaving(true);

    try {
      await apiRequest<PerformanceGoal>(
        `/goals/${editingGoal.id}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            employee_id: Number(goalForm.employee_id),
            title: goalForm.title.trim(),
            description: goalForm.description.trim() || null,
            category: goalForm.category.trim() || "General",
            cycle: goalForm.cycle.trim() || "2026",
            due_date: goalForm.due_date || null,
            progress,
            status: goalForm.status,
            priority: goalForm.priority,
          }),
        }
      );

      await loadGoals();

      setShowGoalModal(false);
      setEditingGoal(null);
      setGoalForm({ ...EMPTY_GOAL_FORM });
    } catch (err) {
      setGoalFormError(
        err instanceof Error
          ? err.message
          : "Unable to update performance goal."
      );
    } finally {
      setGoalSaving(false);
    }
  }

  async function handleGoalDelete(goalId: number) {
    if (deletingGoalId !== null) return;

    const confirmed = window.confirm(
      "Delete this performance goal? This action cannot be undone."
    );

    if (!confirmed) return;

    setDeletingGoalId(goalId);

    try {
      await apiRequest(`/goals/${goalId}`, {
        method: "DELETE",
      });

      await loadGoals();
    } catch (err) {
      setGoalsError(
        err instanceof Error
          ? err.message
          : "Unable to delete performance goal."
      );
    } finally {
      setDeletingGoalId(null);
    }
  }


  async function handleEmployeeGoalUpdate(
    goalId: number,
    progress: number,
    status: string
  ) {
    if (Number.isNaN(progress) || progress < 0 || progress > 100) {
      setGoalsError("Progress must be between 0 and 100.");
      return;
    }

    if (status === "Completed" && progress !== 100) {
      setGoalsError("A completed goal must have 100% progress.");
      return;
    }

    setGoalUpdatingId(goalId);
    setGoalsError("");

    try {
      await apiRequest<PerformanceGoal>(
        `/goals/${goalId}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            progress,
            status,
          }),
        }
      );

      await loadGoals();
    } catch (err) {
      setGoalsError(
        err instanceof Error
          ? err.message
          : "Unable to update your goal."
      );
    } finally {
      setGoalUpdatingId(null);
    }
  }

  function openAddModal() {

    setEditingEmployee(null);

    setForm({
      ...EMPTY_FORM,
    });

    setFormError("");
    setShowModal(true);
  }


  function openEditModal(
    employee: Employee
  ) {

    setEditingEmployee(
      employee
    );


    setForm({

      employee_id:
        employee.employee_id,

      full_name:
        employee.full_name,

      email:
        employee.email,

      department:
        employee.department,

      designation:
        employee.designation,

      employment_type:
        employee.employment_type,

      date_of_joining:
        employee.date_of_joining
          .slice(0, 10),

      status:
        employee.status,

      location:
        employee.location ?? "",

      manager:
        employee.manager ?? "",

      performance_score:
        employee.performance_score ===
        null
          ? ""
          : String(
              employee.performance_score
            ),

      skills:
        employee.skills ?? "",

      is_active:
        employee.is_active,
    });


    setFormError("");
    setShowModal(true);
  }


  function closeModal() {

    if (saving) {
      return;
    }


    setShowModal(false);

    setEditingEmployee(null);

    setForm({
      ...EMPTY_FORM,
    });

    setFormError("");
  }


  function setCandidateField(field: keyof CandidateForm, value: string) {
    setCandidateForm((current) => ({ ...current, [field]: value }));
  }

  function openAddCandidateModal() {
    setEditingCandidate(null);
    setCandidateForm({ ...EMPTY_CANDIDATE_FORM });
    setCandidateError("");
    setShowCandidateModal(true);
  }

  function openEditCandidateModal(candidate: Candidate) {
    setEditingCandidate(candidate);
    setCandidateForm({
      candidate_id: candidate.candidate_id,
      full_name: candidate.full_name,
      email: candidate.email,
      role: candidate.role,
      department: candidate.department,
      source: candidate.source,
      stage: candidate.stage,
      applied_date: candidate.applied_date.slice(0, 10),
      interview_date: candidate.interview_date?.slice(0, 10) ?? "",
      offer_date: candidate.offer_date?.slice(0, 10) ?? "",
      hired_date: candidate.hired_date?.slice(0, 10) ?? "",
      recruiter: candidate.recruiter ?? "",
      notes: candidate.notes ?? "",
    });
    setCandidateError("");
    setShowCandidateModal(true);
  }

  function closeCandidateModal() {
    if (candidateSaving) return;
    setShowCandidateModal(false);
    setEditingCandidate(null);
    setCandidateForm({ ...EMPTY_CANDIDATE_FORM });
    setCandidateError("");
  }

  async function handleCandidateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCandidateError("");

    if (!candidateForm.candidate_id.trim() || !candidateForm.full_name.trim() || !candidateForm.email.trim() || !candidateForm.role.trim() || !candidateForm.department.trim() || !candidateForm.applied_date) {
      setCandidateError("Candidate ID, name, email, role, department and applied date are required.");
      return;
    }

    setCandidateSaving(true);
    try {
      const payload = {
        candidate_id: candidateForm.candidate_id.trim(),
        full_name: candidateForm.full_name.trim(),
        email: candidateForm.email.trim(),
        role: candidateForm.role.trim(),
        department: candidateForm.department.trim(),
        source: candidateForm.source.trim() || "Direct",
        stage: candidateForm.stage,
        applied_date: candidateForm.applied_date,
        interview_date: candidateForm.interview_date || null,
        offer_date: candidateForm.offer_date || null,
        hired_date: candidateForm.hired_date || null,
        recruiter: candidateForm.recruiter.trim() || null,
        notes: candidateForm.notes.trim() || null,
      };

      const saved = editingCandidate
        ? await apiRequest<Candidate>(`/candidates/${editingCandidate.id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await apiRequest<Candidate>("/candidates", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });

      setCandidates((current) =>
        editingCandidate
          ? current.map((candidate) => candidate.id === saved.id ? saved : candidate)
          : [saved, ...current]
      );
      await loadDashboard();
      closeCandidateModal();
    } catch (err) {
      setCandidateError(err instanceof Error ? err.message : "Unable to save candidate.");
    } finally {
      setCandidateSaving(false);
    }
  }

  async function handleDeleteCandidate(candidate: Candidate) {
    if (!window.confirm(`Delete candidate ${candidate.full_name}?`)) return;
    setDeletingCandidateId(candidate.id);
    try {
      await apiRequest(`/candidates/${candidate.id}`, { method: "DELETE" });
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete candidate.");
    } finally {
      setDeletingCandidateId(null);
    }
  }

  function openCandidateFilePicker() {
    candidateFileInputRef.current?.click();
  }

  async function handleCandidateCsvUpload(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = parseCandidateCsv(text);
      setImportRows(parsed.validRows);
      setImportErrors(parsed.errors);
      setImportMessage(
        parsed.validRows.length
          ? `${parsed.validRows.length} valid candidate${parsed.validRows.length === 1 ? "" : "s"} ready to import.`
          : "No valid candidate rows found."
      );
      setShowImportModal(true);
    } catch (err) {
      setImportRows([]);
      setImportErrors([]);
      setImportMessage(
        err instanceof Error ? err.message : "Unable to read the CSV file."
      );
      setShowImportModal(true);
    }
  }

  function closeImportModal() {
    if (importSaving) return;
    setShowImportModal(false);
    setImportRows([]);
    setImportErrors([]);
    setImportMessage("");
  }

  async function importCandidateRows() {
    if (!importRows.length) return;
    setImportSaving(true);
    setImportMessage("");

    try {
      const result = await apiRequest<CandidateImportResult>(
        "/candidates/import",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(importRows),
        }
      );

      setCandidates((current) => [
        ...result.candidates,
        ...current,
      ]);
      setImportRows([]);
      setImportErrors(result.errors);
      setImportMessage(
        `${result.imported} candidate${result.imported === 1 ? "" : "s"} imported${result.failed ? `; ${result.failed} skipped` : ""}.`
      );
      await loadDashboard();

      if (!result.failed) {
        setTimeout(() => closeImportModal(), 700);
      }
    } catch (err) {
      setImportMessage(
        err instanceof Error ? err.message : "Unable to import candidates."
      );
    } finally {
      setImportSaving(false);
    }
  }

  /* ==========================================================
     CREATE / UPDATE
     ========================================================== */

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {

    event.preventDefault();

    setFormError("");


    if (!form.employee_id.trim()) {
      setFormError(
        "Employee ID is required."
      );
      return;
    }


    if (!form.full_name.trim()) {
      setFormError(
        "Full name is required."
      );
      return;
    }


    if (!form.email.trim()) {
      setFormError(
        "Email is required."
      );
      return;
    }


    if (!form.department.trim()) {
      setFormError(
        "Department is required."
      );
      return;
    }


    if (!form.designation.trim()) {
      setFormError(
        "Designation is required."
      );
      return;
    }


    if (!form.date_of_joining) {
      setFormError(
        "Date of joining is required."
      );
      return;
    }


    const performanceScore =
      form.performance_score.trim() === ""
        ? null
        : Number(
            form.performance_score
          );


    if (
      performanceScore !== null &&
      (
        !Number.isFinite(
          performanceScore
        ) ||
        performanceScore < 0 ||
        performanceScore > 100
      )
    ) {

      setFormError(
        "Performance score must be between 0 and 100."
      );

      return;
    }


    setSaving(true);


    try {

      const payload = {

        employee_id:
          form.employee_id.trim(),

        full_name:
          form.full_name.trim(),

        email:
          form.email.trim(),

        department:
          form.department.trim(),

        designation:
          form.designation.trim(),

        employment_type:
          form.employment_type,

        date_of_joining:
          form.date_of_joining,

        status:
          form.status,

        location:
          form.location.trim() ||
          null,

        manager:
          form.manager.trim() ||
          null,

        performance_score:
          performanceScore,

        skills:
          form.skills.trim() ||
          null,

        is_active:
          form.is_active,
      };


      if (editingEmployee) {

        await apiRequest<Employee>(
          `/employees/${editingEmployee.id}`,
          {
            method: "PUT",

            headers: {
              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify(
                payload
              ),
          }
        );

      } else {

        await apiRequest<Employee>(
          "/employees",
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify(
                payload
              ),
          }
        );
      }


      closeModal();

      await loadDashboard();

    } catch (err) {

      console.error(
        "Save employee error:",
        err
      );


      setFormError(
        err instanceof Error
          ? err.message
          : "Unable to save employee."
      );

    } finally {

      setSaving(false);
    }
  }


  /* ==========================================================
     DELETE
     ========================================================== */

  async function handleDelete(
    employee: Employee
  ) {

    const confirmed =
      window.confirm(
        `Are you sure you want to delete ${employee.full_name}?`
      );


    if (!confirmed) {
      return;
    }


    setDeletingId(
      employee.id
    );

    setError("");


    try {

      await apiRequest<{
        message: string;
        employee_id: number;
      }>(
        `/employees/${employee.id}`,
        {
          method: "DELETE",
        }
      );


      await loadDashboard();

    } catch (err) {

      console.error(
        "Delete employee error:",
        err
      );


      setError(
        err instanceof Error
          ? err.message
          : "Unable to delete employee."
      );

    } finally {

      setDeletingId(null);
    }
  }


  async function saveUser(event: FormEvent) {
    event.preventDefault();
    try {
      setUserSaving(true);
      setUserError("");
      const created = await apiRequest<AppUser>("/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: userForm.email,
          password: userForm.password,
          role: userForm.role,
          employee_id: userForm.role === "employee" && userForm.employee_id ? Number(userForm.employee_id) : null,
        }),
      });
      setUsers((current) => [...current, created]);
      setUserForm({ ...EMPTY_USER_FORM });
      setShowUserModal(false);
      await loadAuditLogs();
    } catch (err) {
      setUserError(err instanceof Error ? err.message : "Unable to create user.");
    } finally {
      setUserSaving(false);
    }
  }

  async function updateUser(user: AppUser, changes: { role?: string; is_active?: boolean; password?: string }) {
    try {
      setUserError("");
      const saved = await apiRequest<AppUser>(`/users/${user.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changes),
      });
      setUsers((current) => current.map((item) => item.id === saved.id ? saved : item));
      await loadAuditLogs();
    } catch (err) {
      setUserError(err instanceof Error ? err.message : "Unable to update user.");
    }
  }

  async function deleteUser(user: AppUser) {
    if (user.email === authUser?.email) {
      setUserError("You cannot delete the administrator account you are currently using.");
      return;
    }

    const confirmed = window.confirm(
      `Delete the user account for ${user.email}?\n\nThis permanently removes the login account${user.employee_name ? ` and its link to ${user.employee_name}.` : "."}`
    );
    if (!confirmed) return;

    try {
      setUserDeletingId(user.id);
      setUserError("");
      await apiRequest<{ message: string; email: string }>(`/users/${user.id}`, {
        method: "DELETE",
      });
      setUsers((current) => current.filter((item) => item.id !== user.id));
      await loadAuditLogs();
    } catch (err) {
      setUserError(err instanceof Error ? err.message : "Unable to delete user.");
    } finally {
      setUserDeletingId(null);
    }
  }

  async function linkUserEmployee(user: AppUser, employeeId: string) {
    try {
      setUserError("");
      const saved = await apiRequest<AppUser>(`/users/${user.id}/employee`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employee_id: employeeId ? Number(employeeId) : null }),
      });
      setUsers((current) => current.map((item) => item.id === saved.id ? saved : item));
      await loadAuditLogs();
    } catch (err) {
      setUserError(err instanceof Error ? err.message : "Unable to link employee profile.");
      setUsers((current) => [...current]);
    }
  }

  const auditActions = useMemo(
    () => Array.from(new Set(auditLogs.map((log) => log.action))).sort(),
    [auditLogs]
  );

  const auditModules = useMemo(
    () => Array.from(new Set(auditLogs.map((log) => log.module))).sort(),
    [auditLogs]
  );

  const filteredAuditLogs = useMemo(() => {
    const query = auditSearch.trim().toLowerCase();

    return auditLogs.filter((log) => {
      const matchesAction =
        auditActionFilter === "All" || log.action === auditActionFilter;
      const matchesModule =
        auditModuleFilter === "All" || log.module === auditModuleFilter;

      const searchable = [
        log.actor_email,
        log.action,
        log.module,
        log.target_type ?? "",
        log.target_id ?? "",
        log.details ?? "",
      ].join(" ").toLowerCase();

      return matchesAction && matchesModule && (!query || searchable.includes(query));
    });
  }, [auditLogs, auditSearch, auditActionFilter, auditModuleFilter]);

  const auditTotalPages = Math.max(
    1,
    Math.ceil(filteredAuditLogs.length / AUDIT_PAGE_SIZE)
  );

  const paginatedAuditLogs = useMemo(() => {
    const safePage = Math.min(auditPage, auditTotalPages);
    const start = (safePage - 1) * AUDIT_PAGE_SIZE;
    return filteredAuditLogs.slice(start, start + AUDIT_PAGE_SIZE);
  }, [filteredAuditLogs, auditPage, auditTotalPages]);

  useEffect(() => {
    setAuditPage(1);
  }, [auditSearch, auditActionFilter, auditModuleFilter]);

  useEffect(() => {
    if (auditPage > auditTotalPages) {
      setAuditPage(auditTotalPages);
    }
  }, [auditPage, auditTotalPages]);


  function getAuditActionClass(action: string) {
    if (action.includes("FAILED") || action.includes("DELETED")) {
      return "audit-action audit-action-attention";
    }
    if (action.includes("CREATED") || action.includes("IMPORTED") || action.includes("LINKED")) {
      return "audit-action audit-action-success";
    }
    if (action.includes("LOGOUT") || action.includes("UNLINKED")) {
      return "audit-action audit-action-muted";
    }
    return "audit-action audit-action-info";
  }


  function formatDateTime(value: string | null | undefined) {
    if (!value) return "Not provided";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return "Not provided";

    return new Intl.DateTimeFormat("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(parsed);
  }


  /* ==========================================================
     BAR WIDTH
     ========================================================== */

  function barWidth(
    value: number,
    data: Record<string, number>
  ) {

    const maximum =
      Math.max(
        ...Object.values(data),
        0
      );


    if (!maximum) {
      return 0;
    }


    return Math.max(
      (value / maximum) * 100,
      8
    );
  }


  /* ==========================================================
     LOADING
     ========================================================== */

  if (!authReady) {
    return (
      <main className="dashboard">
        <div className="message-card">Checking your HumaveliOS session...</div>
      </main>
    );
  }


  if (authUser?.role === "employee") {
    const employee = employees[0];
    const profileCompleteness = employee ? getEmployeeCompleteness(employee) : 0;

    return (
      <main className="dashboard employee-dashboard">
        <div className="employee-workspace">
          <header className="employee-workspace-topbar">
            <div className="self-brand">
              <div className="brand-icon">
                <img src="/humavelios-logo.png" alt="HumaveliOS logo" width="38" height="38" style={{ width: "38px", height: "38px", maxWidth: "38px", maxHeight: "38px", objectFit: "contain", borderRadius: "8px" }} />
              </div>
              <div>
                <strong>HumaveliOS</strong>
                <span>People. Work. Intelligence.</span>
              </div>
            </div>

            <div className="employee-topbar-actions">
              <div className="employee-account">
                <div className="account-avatar">
                  {authUser?.email?.charAt(0).toUpperCase() || "E"}
                </div>
                <div>
                  <strong>{authUser?.email || "Employee"}</strong>
                  <span>Employee</span>
                </div>
              </div>
              <button type="button" className="sidebar-logout" onClick={handleLogout}>
                Logout
              </button>
            </div>
          </header>

          {loading ? (
            <div className="message-card">Loading your Employee Workspace...</div>
          ) : employee ? (
            <>
              <section className="employee-welcome-card">
                <div>
                  <span className="eyebrow">Employee Workspace</span>
                  <h1>Welcome back, {displayText(employee.full_name, "Employee")}</h1>
                  <p>
                    Your HumaveliOS workspace brings your employment information,
                    people data and personal HR snapshot into one place.
                  </p>
                </div>
                <div className="employee-welcome-badge">
                  <span>Current status</span>
                  <strong>{displayText(employee.status, "Not provided")}</strong>
                </div>
              </section>

              <section className="employee-self-kpi-grid">
                <div className="employee-self-kpi">
                  <span>Department</span>
                  <strong>{displayText(employee.department)}</strong>
                </div>
                <div className="employee-self-kpi">
                  <span>Designation</span>
                  <strong>{displayText(employee.designation)}</strong>
                </div>
                <div className="employee-self-kpi">
                  <span>Tenure</span>
                  <strong>{calculateTenure(employee)}</strong>
                </div>
                <div className="employee-self-kpi">
                  <span>Performance</span>
                  <strong>{displayPerformance(employee.performance_score)}</strong>
                </div>
                <div className="employee-self-kpi">
                  <span>Manager</span>
                  <strong>{displayText(employee.manager)}</strong>
                </div>
                <div className="employee-self-kpi">
                  <span>Location</span>
                  <strong>{displayText(employee.location)}</strong>
                </div>
              </section>

              <section className="employee-dashboard-grid">
                <div className="panel employee-profile-card">
                  <div className="panel-header">
                    <div>
                      <h2>My Profile</h2>
                      <p>Your current employee information</p>
                    </div>
                    <span className="employee-count">{profileCompleteness}% complete</span>
                  </div>

                  <div className="employee-profile-summary">
                    <div className="employee-profile-avatar">
                      {displayText(employee.full_name, "?").charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <h3>{displayText(employee.full_name, "Unnamed employee")}</h3>
                      <p>{displayText(employee.employee_id, "No employee ID")} · {displayText(employee.email, "No email")}</p>
                    </div>
                  </div>

                  <div className="self-profile-grid">
                    <div><span>Employee ID</span><strong>{displayText(employee.employee_id)}</strong></div>
                    <div><span>Email</span><strong>{displayText(employee.email)}</strong></div>
                    <div><span>Employment Type</span><strong>{displayText(employee.employment_type)}</strong></div>
                    <div><span>Date of Joining</span><strong>{formatDate(employee.date_of_joining)}</strong></div>
                    <div><span>Location</span><strong>{displayText(employee.location)}</strong></div>
                    <div><span>Manager</span><strong>{displayText(employee.manager)}</strong></div>
                    <div><span>Status</span><strong>{displayText(employee.status)}</strong></div>
                    <div><span>Skills</span><strong>{displayText(employee.skills)}</strong></div>
                  </div>
                </div>

                <div className="panel employee-snapshot-card">
                  <div className="panel-header">
                    <div>
                      <h2>My HR Snapshot</h2>
                      <p>Information currently recorded for your account</p>
                    </div>
                  </div>

                  <div className="employee-snapshot-list">
                    <div>
                      <span>Lifecycle</span>
                      <strong>Available through your employee record</strong>
                    </div>
                    <div>
                      <span>Performance</span>
                      <strong>{displayPerformance(employee.performance_score)}</strong>
                    </div>
                    <div>
                      <span>Profile completeness</span>
                      <strong>{profileCompleteness}%</strong>
                    </div>
                    <div>
                      <span>Data source</span>
                      <strong>HumaveliOS employee profile</strong>
                    </div>
                  </div>

                  <div className="employee-data-note">
                    <strong>Data transparency</strong>
                    <span>
                      This workspace shows information currently stored in HumaveliOS.
                      It does not infer missing HR or employment information.
                    </span>
                  </div>
                </div>
              </section>

              <section className="panel employee-modules-panel">
                <div className="panel-header">
                  <div>
                    <h2>Employee Services</h2>
                    <p>Self-service modules planned for your workspace</p>
                  </div>
                  <span className="employee-count">Coming next</span>
                </div>

                <div className="employee-module-grid">
                  <div className="employee-module-card">
                    <div className="employee-module-icon">◷</div>
                    <div><strong>Leave</strong><span>Leave balance and requests</span></div>
                    <small>Coming next</small>
                  </div>
                  <div className="employee-module-card">
                    <div className="employee-module-icon">✓</div>
                    <div><strong>Attendance</strong><span>Attendance and work-time summary</span></div>
                    <small>Coming next</small>
                  </div>
                                    <div className="employee-module-card employee-goals-module">
                    <div className="employee-module-icon">◎</div>

                    <div className="employee-goals-module-content">
                      <strong>Goals &amp; Performance</strong>
                      <span>Goals, progress and performance updates</span>

                      {goalsLoading ? (
                        <small>Loading goals...</small>
                      ) : goals.length === 0 ? (
                        <small>No goals assigned yet</small>
                      ) : (
                        <div className="employee-goals-list">
                          {goals.map((goal) => (
                            <div className="employee-goal-item" key={goal.id}>
                              <div className="employee-goal-top">
                                <div>
                                  <strong>{goal.title}</strong>
                                  <span>
                                    {displayText(goal.category)} · {displayText(goal.cycle)}
                                  </span>
                                </div>

                                <span className="status-badge">
                                  {goal.status}
                                </span>
                              </div>

                              <div className="goal-progress-cell">
                                <div className="goal-progress-track">
                                  <div
                                    className="goal-progress-fill"
                                    style={{
                                      width: `${Math.max(0, Math.min(100, goal.progress))}%`,
                                    }}
                                  />
                                </div>
                                <strong>{goal.progress}%</strong>
                              </div>

                              <div className="employee-goal-meta">
                                <span>
                                  Due: {goal.due_date ? formatDate(goal.due_date) : "No due date"}
                                </span>
                              </div>

                              <div className="employee-goal-controls">
                                <label>
                                  <span>Progress (%)</span>
                                  <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    defaultValue={goal.progress}
                                    id={`goal-progress-${goal.id}`}
                                  />
                                </label>

                                <label>
                                  <span>Status</span>
                                  <select
                                    defaultValue={goal.status}
                                    id={`goal-status-${goal.id}`}
                                  >
                                    {GOAL_STATUSES.map((status) => (
                                      <option key={status} value={status}>
                                        {status}
                                      </option>
                                    ))}
                                  </select>
                                </label>

                                <button
                                  type="button"
                                  className="secondary-button"
                                  disabled={goalUpdatingId === goal.id}
                                  onClick={() => {
                                    const progressElement = document.getElementById(
                                      `goal-progress-${goal.id}`
                                    ) as HTMLInputElement | null;

                                    const statusElement = document.getElementById(
                                      `goal-status-${goal.id}`
                                    ) as HTMLSelectElement | null;

                                    handleEmployeeGoalUpdate(
                                      goal.id,
                                      Number(progressElement?.value ?? goal.progress),
                                      statusElement?.value ?? goal.status
                                    );
                                  }}
                                >
                                  {goalUpdatingId === goal.id
                                    ? "Updating..."
                                    : "Update Goal"}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="employee-module-card">
                    <div className="employee-module-icon">▤</div>
                    <div><strong>Documents</strong><span>HR documents and employee records</span></div>
                    <small>Coming next</small>
                  </div>
                </div>
              </section>

              <div className="employee-workspace-footer">
                <span>HumaveliOS · People. Work. Intelligence.</span>
                <button type="button" className="secondary-button" onClick={loadMyEmployeeProfile} disabled={loading}>
                  {loading ? "Refreshing..." : "Refresh My Profile"}
                </button>
              </div>
            </>
          ) : (
            <section className="panel employee-missing-profile">
              <div className="employee-missing-icon">!</div>
              <div>
                <h2>No linked employee profile</h2>
                <p>{error || "Ask HR to link your work account to your employee profile."}</p>
              </div>
              <button type="button" className="secondary-button" onClick={loadMyEmployeeProfile} disabled={loading}>
                Retry
              </button>
            </section>
          )}
        </div>
      </main>
    );
  }

  if (
    loading &&
    !analytics
  ) {

    return (
      <main className="dashboard">

        <div className="message-card">
          Loading HumaveliOS data...
        </div>

      </main>
    );
  }


  /* ==========================================================
     PAGE
     ========================================================== */

  return (
    <main className="dashboard">

      <div className="app-layout">

        <aside className={`sidebar ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
          <div className="sidebar-brand">
            <div className="brand-icon-wrapper" onClick={() => setSidebarCollapsed(!sidebarCollapsed)} style={{ cursor: "pointer" }} title={sidebarCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}>
              <img src="/humavelios-logo.png" alt="HumaveliOS logo" className="brand-logo" width="38" height="38" style={{ width: "38px", height: "38px", maxWidth: "38px", maxHeight: "38px", objectFit: "contain", borderRadius: "8px" }} />
              <div className="brand-pulse-dot" title="Live Enterprise Sync"></div>
            </div>
            {!sidebarCollapsed && (
              <div className="brand-text">
                <div className="brand-title-row">
                  <strong>HumaveliOS</strong>
                  <span className="brand-version-tag">ENTERPRISE</span>
                </div>
                <span className="brand-subtitle">People &amp; Talent OS</span>
              </div>
            )}
            <button
              type="button"
              className="sidebar-collapse-btn"
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              title={sidebarCollapsed ? "Expand Sidebar (Ctrl+B)" : "Collapse Sidebar (Ctrl+B)"}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: sidebarCollapsed ? "rotate(180deg)" : "none", transition: "transform 0.2s ease" }}>
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
          </div>

          {!sidebarCollapsed && (
            <div className="sidebar-org-pill">
              <div className="org-avatar">🏢</div>
              <div className="org-info">
                <span className="org-name">HumaveliOS Workspace</span>
                <span className="org-status">● Workspace Active</span>
              </div>
            </div>
          )}

          <div className="sidebar-scrollable-nav">
            {NAV_GROUPS.map((group) => {
              const visibleItems = group.items.filter((item) => {
                const role = authUser?.role || "employee";
                if (item.id === "audit") return role === "admin";
                if (role === "admin" || role === "hr") return true;
                if (role === "manager") {
                  return ["overview", "employees", "analytics", "goals", "onboarding"].includes(item.id);
                }
                return false;
              });

              if (visibleItems.length === 0) return null;

              return (
                <div className="sidebar-group" key={group.group}>
                  {!sidebarCollapsed && <div className="sidebar-section-label">{group.group}</div>}
                  <nav className="sidebar-nav">
                    {visibleItems.map((item) => {
                      const isActive = activeView === item.id;
                      return (
                        <button
                          type="button"
                          key={item.id}
                          className={`nav-item ${isActive ? "active" : ""}`}
                          onClick={() => {
  setActiveView(item.id as ViewId);

  if (item.id === "onboarding") {
    void loadOnboarding();
  }
}}
                          title={sidebarCollapsed ? `${item.label} — ${item.description}` : undefined}
                        >
                          <span className="nav-item-icon">
                            <NavIcon name={item.icon} />
                          </span>
                          {!sidebarCollapsed && <span className="nav-item-label">{item.label}</span>}
                          {!sidebarCollapsed && "badge" in item && item.badge && (
                            <span className="nav-item-badge">{item.badge}</span>
                          )}
                          {isActive && <span className="nav-item-indicator"></span>}
                        </button>
                      );
                    })}
                  </nav>
                </div>
              );
            })}
          </div>

          <div className="sidebar-footer">
            <div className="sidebar-account-card">
              <div className="account-avatar-wrapper">
                <div className="account-avatar">{authUser?.email?.charAt(0).toUpperCase() || "A"}</div>
                <div className="account-status-dot"></div>
              </div>
              {!sidebarCollapsed && (
                <div className="account-details">
                  <strong title={authUser?.email || "Admin"}>{authUser?.email || "Admin Account"}</strong>
                  <span className="account-role-badge">{authUser?.role?.toUpperCase() || "ADMIN"}</span>
                </div>
              )}
              <button
                type="button"
                className="btn-icon-logout"
                title="Sign out of HumaveliOS"
                onClick={handleLogout}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
              </button>
            </div>
          </div>
        </aside>

        <div className="dashboard-content">

      {/* ======================================================
          HEADER
          ====================================================== */}

      <header className="topbar">
        <div className="topbar-left">
          <button
            className="topbar-toggle-sidebar-btn"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            title={sidebarCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>
          <div className="topbar-breadcrumbs">
            <span className="breadcrumb-org">HumaveliOS</span>
            <span className="breadcrumb-divider">/</span>
            <span className="breadcrumb-module">{NAV_ITEMS.find((item) => item.id === activeView)?.label}</span>
          </div>
          <div className="topbar-title-row">
            <h1>{NAV_ITEMS.find((item) => item.id === activeView)?.label}</h1>
            <p className="topbar-desc">{NAV_ITEMS.find((item) => item.id === activeView)?.description}</p>
          </div>
        </div>

        <div className="topbar-center">
          <div className="global-search-bar">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              type="text"
              placeholder="Search directory, skills, teams..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div className="topbar-right">

          <button
            className="topbar-action-btn refresh-btn"
            onClick={() => loadDashboard()}
            disabled={loading}
            title="Refresh workforce records"
          >
            <svg className={loading ? "spin" : ""} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
              <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
              <path d="M16 21h5v-5" />
            </svg>
            <span>{loading ? "Syncing..." : "Refresh Data"}</span>
          </button>

          {authUser?.role !== "employee" && (
            <button
              className="topbar-primary-btn"
              onClick={() => {
                if (activeView === "onboarding") {
                  setShowAiGenerateModal(true);
                } else if (activeView === "recruitment") {
                  openAddCandidateModal();
                } else if (activeView === "goals") {
                  setShowGoalModal(true);
                } else {
                  openAddModal();
                }
              }}
            >
              <span>+ Quick Action</span>
            </button>
          )}
        </div>
      </header>


      {/* ======================================================
          ERROR
          ====================================================== */}

      {error && (

        <div className="error-message">

          <strong>
            Something went wrong
          </strong>

          <span>
            {error}
          </span>

          <button
            onClick={() =>
              setError("")
            }
          >
            Dismiss
          </button>

        </div>
      )}


      {analytics && (

        <>

          {/* ==================================================
              KPI CARDS
              ================================================== */}

          <section className={`stats-grid view-section ${activeView === "overview" ? "view-section-active" : "view-section-hidden"}`}>

            <div className="stat-card">

              <div className="stat-card-top">

                <span>
                  Total Employees
                </span>

                <div className="stat-icon blue">
                  👥
                </div>

              </div>

              <strong>
                {
                  analytics.total_employees
                }
              </strong>

              <small>
                Current workforce
              </small>

            </div>


            <div className="stat-card">

              <div className="stat-card-top">

                <span>
                  Active Employees
                </span>

                <div className="stat-icon green">
                  ✓
                </div>

              </div>

              <strong>
                {
                  analytics.active_employees
                }
              </strong>

              <small>
                Currently active
              </small>

            </div>


            <div className="stat-card">

              <div className="stat-card-top">

                <span>
                  Active Rate
                </span>

                <div className="stat-icon orange">
                  %
                </div>

              </div>

              <strong>
                {analytics.active_rate}%
              </strong>

              <small>
                Share of recorded workforce
              </small>

            </div>


            <div className="stat-card">

              <div className="stat-card-top">

                <span>
                  Avg. Tenure
                </span>

                <div className="stat-icon purple">
                  ◷
                </div>

              </div>

              <strong>
                {analytics.average_tenure_months === null
                  ? "—"
                  : `${analytics.average_tenure_months} mo`}
              </strong>

              <small>
                Based on date of joining
              </small>

            </div>

          </section>


          {/* ==================================================
              PEOPLE INSIGHTS
              ================================================== */}

          <section className={`insights-grid view-section ${activeView === "overview" ? "view-section-active" : "view-section-hidden"}`}>

            <div className="panel insights-panel">
              <div className="panel-header">
                <div>
                  <h2>People Insights</h2>
                  <p>Signals generated from the current workforce data</p>
                </div>
              </div>

              <div className="insight-list">
                {analytics.insights.length > 0 ? (
                  analytics.insights.map((insight, index) => (
                    <div className={`insight-item ${insight.type}`} key={`${insight.title}-${index}`}>
                      <div className="insight-marker">{insight.type === "attention" ? "!" : "i"}</div>
                      <div>
                        <strong>{insight.title}</strong>
                        <p>{insight.message}</p>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="empty-chart">No insights available yet.</div>
                )}
              </div>
            </div>

            <div className="panel">
              <div className="panel-header">
                <div>
                  <h2>Performance Coverage</h2>
                  <p>How complete the performance dataset is</p>
                </div>
              </div>

              <div className="coverage-value">
                <strong>{analytics.performance_coverage}%</strong>
                <span>{analytics.performance_scored_count} of {analytics.total_employees} employees scored{analytics.average_performance_score === null ? "" : ` · Average score ${analytics.average_performance_score}`}</span>
              </div>
              <div className="status-progress">
                <div className="status-progress-active" style={{ width: `${analytics.performance_coverage}%` }} />
              </div>

              <div className="mini-breakdown">
                {Object.entries(analytics.performance_distribution).map(([range, count]) => (
                  <div className="mini-breakdown-row" key={range}>
                    <span>{range}</span>
                    <strong>{count}</strong>
                  </div>
                ))}
              </div>

              {Object.values(analytics.data_quality).some((count) => count > 0) && (
                <div className="data-quality-note">
                  <strong>Data quality</strong>
                  <span>Some employee records have missing or placeholder values and are excluded from relevant analytics.</span>
                  <div className="data-quality-list">
                    {Object.entries(analytics.data_quality)
                      .filter(([, count]) => count > 0)
                      .map(([field, count]) => (
                        <span key={field}>{field.replace(/_/g, " ")} · {count}</span>
                      ))}
                  </div>
                </div>
              )}
            </div>

          </section>

          {/* ==================================================
              ANALYTICS
              ================================================== */}

          <section className={`analytics-grid view-section ${activeView === "analytics" ? "view-section-active" : "view-section-hidden"}`}>

            {/* DEPARTMENT */}

            <div className="panel">

              <div className="panel-header">

                <div>

                  <h2>
                    Department Breakdown
                  </h2>

                  <p>
                    Workforce distribution by department
                  </p>

                </div>

              </div>


              <div className="chart-list">

                {
                  Object.entries(
                    analytics.department_breakdown
                  ).length > 0 ? (

                    Object.entries(
                      analytics.department_breakdown
                    ).map(
                      (
                        [
                          department,
                          count,
                        ]
                      ) => (

                        <div
                          className="chart-item"
                          key={
                            department
                          }
                        >

                          <div className="chart-item-top">

                            <span>
                              {displayText(department)}
                            </span>

                            <strong>
                              {count}
                            </strong>

                          </div>


                          <div className="bar-track">

                            <div
                              className="bar-fill blue-fill"
                              style={{
                                width:
                                  `${barWidth(
                                    count,
                                    analytics.department_breakdown
                                  )}%`,
                              }}
                            />

                          </div>

                        </div>
                      )
                    )

                  ) : (

                    <div className="empty-chart">
                      No department data available.
                    </div>

                  )
                }

              </div>

            </div>


            {/* LOCATION */}

            <div className="panel">

              <div className="panel-header">

                <div>

                  <h2>
                    Location Breakdown
                  </h2>

                  <p>
                    Workforce distribution by location
                  </p>

                </div>

              </div>


              <div className="chart-list">

                {
                  Object.entries(
                    analytics.location_breakdown
                  ).length > 0 ? (

                    Object.entries(
                      analytics.location_breakdown
                    ).map(
                      (
                        [
                          location,
                          count,
                        ]
                      ) => (

                        <div
                          className="chart-item"
                          key={
                            location
                          }
                        >

                          <div className="chart-item-top">

                            <span>
                              {displayText(location)}
                            </span>

                            <strong>
                              {count}
                            </strong>

                          </div>


                          <div className="bar-track">

                            <div
                              className="bar-fill purple-fill"
                              style={{
                                width:
                                  `${barWidth(
                                    count,
                                    analytics.location_breakdown
                                  )}%`,
                              }}
                            />

                          </div>

                        </div>
                      )
                    )

                  ) : (

                    <div className="empty-chart">
                      No location data available.
                    </div>

                  )
                }

              </div>

            </div>


            {/* EMPLOYMENT TYPE */}

            <div className="panel">

              <div className="panel-header">

                <div>

                  <h2>
                    Employment Type
                  </h2>

                  <p>
                    Workforce by employment type
                  </p>

                </div>

              </div>


              <div className="chart-list">

                {
                  Object.entries(
                    analytics.employment_type_breakdown
                  ).length > 0 ? (

                    Object.entries(
                      analytics.employment_type_breakdown
                    ).map(
                      (
                        [
                          employmentType,
                          count,
                        ]
                      ) => (

                        <div
                          className="chart-item"
                          key={
                            employmentType
                          }
                        >

                          <div className="chart-item-top">

                            <span>
                              {displayText(employmentType)}
                            </span>

                            <strong>
                              {count}
                            </strong>

                          </div>


                          <div className="bar-track">

                            <div
                              className="bar-fill green-fill"
                              style={{
                                width:
                                  `${barWidth(
                                    count,
                                    analytics.employment_type_breakdown
                                  )}%`,
                              }}
                            />

                          </div>

                        </div>
                      )
                    )

                  ) : (

                    <div className="empty-chart">
                      No employment type data available.
                    </div>

                  )
                }

              </div>

            </div>


            {/* WORKFORCE STATUS */}

            <div className="panel">

              <div className="panel-header">

                <div>

                  <h2>
                    Workforce Status
                  </h2>

                  <p>
                    Active vs inactive employees
                  </p>

                </div>

              </div>


              <div className="status-summary">

                <div className="status-summary-item">

                  <div className="status-dot green-dot" />

                  <div>

                    <span>
                      Active
                    </span>

                    <strong>
                      {
                        analytics.status_active
                      }
                    </strong>

                  </div>

                </div>


                <div className="status-summary-item">

                  <div className="status-dot red-dot" />

                  <div>

                    <span>
                      Inactive
                    </span>

                    <strong>
                      {
                        analytics.status_inactive
                      }
                    </strong>

                  </div>

                </div>

              </div>


              <div className="status-progress">

                <div
                  className="status-progress-active"
                  style={{
                    width:
                      `${
                        analytics.total_employees
                          ? (
                              analytics.status_active /
                              analytics.total_employees
                            ) * 100
                          : 0
                      }%`,
                  }}
                />

              </div>

            </div>

          </section>


          {/* ==================================================
              WORKFORCE TRENDS
              ================================================== */}

          <section className={`analytics-grid workforce-trends-grid view-section ${activeView === "analytics" ? "view-section-active" : "view-section-hidden"}`}>

            <div className="panel">

              <div className="panel-header">
                <div>
                  <h2>Hiring Trend</h2>
                  <p>Recorded employee joiners over the last 12 months</p>
                </div>
              </div>

              <div className="trend-summary">
                <strong>{analytics.recent_joiners_90_days}</strong>
                <span>joined in the last 90 days</span>
              </div>

              <div className="chart-list trend-list">
                {analytics.monthly_hiring_trend.map((item) => (
                  <div className="chart-item" key={item.month}>
                    <div className="chart-item-top">
                      <span>{item.label}</span>
                      <strong>{item.count}</strong>
                    </div>
                    <div className="bar-track">
                      <div
                        className="bar-fill blue-fill"
                        style={{
                          width: `${barWidth(
                            item.count,
                            Object.fromEntries(
                              analytics.monthly_hiring_trend.map((trend) => [
                                trend.month,
                                trend.count,
                              ])
                            )
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <p className="analytics-note">
                Based on recorded joining dates. This is a hiring-activity trend, not a reconstructed historical headcount.
              </p>

            </div>


            <div className="panel">

              <div className="panel-header">
                <div>
                  <h2>Tenure Distribution</h2>
                  <p>Current workforce grouped by recorded tenure</p>
                </div>
              </div>

              <div className="chart-list">
                {Object.entries(analytics.tenure_distribution).map(([range, count]) => (
                  <div className="chart-item" key={range}>
                    <div className="chart-item-top">
                      <span>{range}</span>
                      <strong>{count}</strong>
                    </div>
                    <div className="bar-track">
                      <div
                        className="bar-fill purple-fill"
                        style={{
                          width: `${barWidth(count, analytics.tenure_distribution)}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>

            </div>

          </section>


          {/* ==================================================
              EMPLOYEE LIFECYCLE
              ================================================== */}

          <section className={`lifecycle-section view-section ${activeView === "lifecycle" ? "view-section-active" : "view-section-hidden"}`}>

            <div className="panel">
              <div className="panel-header lifecycle-header">
                <div>
                  <h2>Employee Lifecycle</h2>
                  <p>Track workforce stages and recorded exits without assuming historical attrition data.</p>
                </div>
                <span className="lifecycle-scope-badge">{analytics.lifecycle.recorded_lifecycle_records} recorded</span>
              </div>

              <div className="lifecycle-kpi-grid">
                <div className="recruitment-kpi"><span>Recent Joiners</span><strong>{analytics.lifecycle.recent_joiners_90_days}</strong><small>Last 90 days</small></div>
                <div className="recruitment-kpi"><span>Recorded Exits</span><strong>{analytics.lifecycle.recorded_exits}</strong><small>Exit dates recorded</small></div>
                <div className="recruitment-kpi"><span>Recent Exits</span><strong>{analytics.lifecycle.recent_exits_90_days}</strong><small>Last 90 days</small></div>
                <div className="recruitment-kpi"><span>Unrecorded Inactive</span><strong>{analytics.lifecycle.unrecorded_inactive}</strong><small>Need lifecycle review</small></div>
              </div>

              <div className="lifecycle-grid">
                <div>
                  <h3>Lifecycle status</h3>
                  <div className="chart-list">
                    {Object.entries(analytics.lifecycle.status_breakdown).map(([status, count]) => (
                      <div className="chart-item" key={status}>
                        <div className="chart-item-top"><span>{status}</span><strong>{count}</strong></div>
                        <div className="bar-track"><div className="bar-fill green-fill" style={{ width: `${barWidth(count, analytics.lifecycle.status_breakdown)}%` }} /></div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h3>Exit reasons</h3>
                  {Object.keys(analytics.lifecycle.exit_reason_breakdown).length ? (
                    <div className="chart-list">
                      {Object.entries(analytics.lifecycle.exit_reason_breakdown).map(([reason, count]) => (
                        <div className="chart-item" key={reason}>
                          <div className="chart-item-top"><span>{reason}</span><strong>{count}</strong></div>
                          <div className="bar-track"><div className="bar-fill purple-fill" style={{ width: `${barWidth(count, analytics.lifecycle.exit_reason_breakdown)}%` }} /></div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="profile-empty">No recorded exit reasons yet.</div>
                  )}
                </div>
              </div>

              <div className="lifecycle-grid lifecycle-secondary-grid">
                <div>
                  <h3>Monthly recorded exits</h3>
                  <div className="chart-list trend-list">
                    {analytics.lifecycle.monthly_exits.map((item) => (
                      <div className="chart-item" key={item.month}>
                        <div className="chart-item-top"><span>{item.label}</span><strong>{item.count}</strong></div>
                        <div className="bar-track"><div className="bar-fill orange-fill" style={{ width: `${barWidth(item.count, Object.fromEntries(analytics.lifecycle.monthly_exits.map((x) => [x.month, x.count])))}%` }} /></div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h3>Lifecycle insights</h3>
                  <div className="insight-list">
                    {analytics.lifecycle.insights.map((insight) => (
                      <div className={`insight-item ${insight.type}`} key={`${insight.title}-${insight.message}`}>
                        <div className="insight-marker">{insight.type === "attention" ? "!" : "i"}</div>
                        <div><strong>{insight.title}</strong><p>{insight.message}</p></div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <p className="analytics-note">{analytics.lifecycle.attrition_note}</p>
            </div>
          </section>


          {/* ==================================================
              RETENTION & EXIT ANALYTICS
              ================================================== */}

          <section className={`retention-section view-section ${activeView === "lifecycle" ? "view-section-active" : "view-section-hidden"}`}>
            <div className="panel">
              <div className="panel-header lifecycle-header">
                <div>
                  <h2>Retention &amp; Exit Analytics</h2>
                  <p>Evidence-based exit patterns from recorded lifecycle data.</p>
                </div>
                <span className="lifecycle-scope-badge">{analytics.lifecycle.recorded_exits} exits recorded</span>
              </div>

              <div className="lifecycle-kpi-grid">
                <div className="recruitment-kpi"><span>Recorded Exits</span><strong>{analytics.lifecycle.recorded_exits}</strong><small>Exit dates recorded</small></div>
                <div className="recruitment-kpi"><span>Recent Exits</span><strong>{analytics.lifecycle.recent_exits_90_days}</strong><small>Last 90 days</small></div>
                <div className="recruitment-kpi"><span>Avg. Tenure at Exit</span><strong>{analytics.lifecycle.average_tenure_at_exit_months === null ? "—" : `${analytics.lifecycle.average_tenure_at_exit_months} mo`}</strong><small>Based on recorded exits</small></div>
                <div className="recruitment-kpi"><span>Exit Reason Coverage</span><strong>{analytics.lifecycle.exit_reason_coverage}%</strong><small>Exits with a reason</small></div>
              </div>

              <div className="lifecycle-grid">
                <div>
                  <h3>Recorded exits by department</h3>
                  {Object.keys(analytics.lifecycle.exit_department_breakdown).length ? (
                    <div className="chart-list">
                      {Object.entries(analytics.lifecycle.exit_department_breakdown).map(([department, count]) => (
                        <div className="chart-item" key={department}>
                          <div className="chart-item-top"><span>{department}</span><strong>{count}</strong></div>
                          <div className="bar-track"><div className="bar-fill blue-fill" style={{ width: `${barWidth(count, analytics.lifecycle.exit_department_breakdown)}%` }} /></div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="profile-empty">No recorded department exit data yet.</div>
                  )}
                </div>

                <div>
                  <h3>Recorded exits by location</h3>
                  {Object.keys(analytics.lifecycle.exit_location_breakdown).length ? (
                    <div className="chart-list">
                      {Object.entries(analytics.lifecycle.exit_location_breakdown).map(([location, count]) => (
                        <div className="chart-item" key={location}>
                          <div className="chart-item-top"><span>{location}</span><strong>{count}</strong></div>
                          <div className="bar-track"><div className="bar-fill purple-fill" style={{ width: `${barWidth(count, analytics.lifecycle.exit_location_breakdown)}%` }} /></div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="profile-empty">No recorded location exit data yet.</div>
                  )}
                </div>
              </div>

              <div className="lifecycle-grid lifecycle-secondary-grid">
                <div>
                  <h3>Exit reasons</h3>
                  {Object.keys(analytics.lifecycle.exit_reason_breakdown).length ? (
                    <div className="chart-list">
                      {Object.entries(analytics.lifecycle.exit_reason_breakdown).map(([reason, count]) => (
                        <div className="chart-item" key={reason}>
                          <div className="chart-item-top"><span>{reason}</span><strong>{count}</strong></div>
                          <div className="bar-track"><div className="bar-fill orange-fill" style={{ width: `${barWidth(count, analytics.lifecycle.exit_reason_breakdown)}%` }} /></div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="profile-empty">No recorded exit reasons yet.</div>
                  )}
                </div>

                <div>
                  <h3>Retention insights</h3>
                  <div className="insight-list">
                    {analytics.lifecycle.retention_insights.map((insight) => (
                      <div className={`insight-item ${insight.type}`} key={`${insight.title}-${insight.message}`}>
                        <div className="insight-marker">{insight.type === "attention" ? "!" : "i"}</div>
                        <div><strong>{insight.title}</strong><p>{insight.message}</p></div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <p className="analytics-note">{analytics.lifecycle.attrition_note}</p>
            </div>
          </section>


          
          {/* ==================================================
              AI HYPER-PERSONALIZED ONBOARDING VIEW
              ================================================== */}
          <section className={`panel view-section ${activeView === "onboarding" ? "view-section-active" : "view-section-hidden"}`}>
            <div className="onboarding-container">
              {/* AI Hero Banner */}
              <div className="onboarding-ai-hero">
                <div className="onboarding-hero-content">
                  <div className="onboarding-hero-badge">✨ AI Co-Pilot &amp; Intelligence</div>
                  <h1 className="onboarding-hero-title">AI-Generated Hyper-Personalized Onboarding</h1>
                  <p className="onboarding-hero-desc">
                    Accelerate time-to-productivity with custom 30-60-90 day milestone roadmaps synthesized directly from candidate skills, department roles, seniority level, and focus areas.
                  </p>
                </div>
                {authUser?.role !== "employee" && (
                  <div className="onboarding-hero-action">
                    <button
                      className="btn-ai-generate"
                      onClick={() => {
                        setAiForm({
                          employee_id: employees.length > 0 ? String(employees[0].id) : "",
                          experience_level: "Mid-Level",
                          mentor_name: "",
                          focus_areas: "",
                          custom_notes: "",
                        });
                        setAiFormError("");
                        setShowAiGenerateModal(true);
                      }}
                    >
                      <span>✨</span> Generate AI Roadmap
                    </button>
                  </div>
                )}
              </div>

              {/* KPI Summary Cards */}
              {onboardingSummary && (
                <div className="onboarding-kpis">
                  <div className="onboarding-kpi-card">
                    <span className="onboarding-kpi-label">Active Journeys</span>
                    <strong className="onboarding-kpi-value">{onboardingSummary.active_plans}</strong>
                    <span className="onboarding-kpi-subtitle">In-progress employee roadmaps</span>
                  </div>
                  <div className="onboarding-kpi-card">
                    <span className="onboarding-kpi-label">Avg. Completion</span>
                    <strong className="onboarding-kpi-value">{onboardingSummary.average_progress}%</strong>
                    <span className="onboarding-kpi-subtitle">Across all active hires</span>
                  </div>
                  <div className="onboarding-kpi-card">
                    <span className="onboarding-kpi-label">Graduated (90 Days)</span>
                    <strong className="onboarding-kpi-value">{onboardingSummary.completed_plans}</strong>
                    <span className="onboarding-kpi-subtitle">Completed 100% milestones</span>
                  </div>
                  <div className="onboarding-kpi-card">
                    <span className="onboarding-kpi-label">Milestone Tasks</span>
                    <strong className="onboarding-kpi-value">
                      {onboardingSummary.total_tasks_completed} / {onboardingSummary.total_tasks_count}
                    </strong>
                    <span className="onboarding-kpi-subtitle">Completed vs total assigned</span>
                  </div>
                </div>
              )}

              {/* Main Workspace: Left List, Right Detail */}
              <div className="onboarding-workspace-grid">
                {/* Left Column: Plan Selector & Directory */}
                <div className="onboarding-sidebar-panel">
                  <div className="onboarding-panel-header">
                    <h3>Onboarding Cohorts</h3>
                    <span className="badge-count">{filteredOnboardingPlans.length}</span>
                  </div>

                  <div className="filter-row" style={{ display: "flex", gap: "8px" }}>
                    <input
                      type="text"
                      placeholder="Search hire or role..."
                      value={onboardingSearch}
                      onChange={(e) => setOnboardingSearch(e.target.value)}
                      style={{ width: "100%", padding: "7px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "12px" }}
                    />
                  </div>

                  {onboardingLoading ? (
                    <div className="profile-empty">Loading onboarding roadmaps...</div>
                  ) : filteredOnboardingPlans.length === 0 ? (
                    <div className="onboarding-empty-state">
                      <span className="onboarding-empty-icon">📋</span>
                      <p className="onboarding-empty-title">No plans found</p>
                      <p className="onboarding-empty-desc">Click "Generate AI Roadmap" above to create an employee onboarding journey.</p>
                    </div>
                  ) : (
                    <div className="onboarding-plans-list">
                      {filteredOnboardingPlans.map((plan) => {
                        const isSelected = selectedPlan?.id === plan.id;
                        return (
                          <div
                            key={plan.id}
                            className={`onboarding-card-item ${isSelected ? "active" : ""}`}
                            onClick={() => setSelectedPlanId(plan.id)}
                          >
                            <div className="onboarding-card-top">
                              <div>
                                <div className="onboarding-card-name">{plan.employee_name || `Employee #${plan.employee_id}`}</div>
                                <div className="onboarding-card-role">{plan.role_title} • {plan.department}</div>
                              </div>
                              <span className={`status-pill status-${plan.status.toLowerCase().replace(/\s+/g, "-")}`}>
                                {plan.status}
                              </span>
                            </div>

                            <div className="onboarding-card-meta">
                              <span>⚡ {plan.experience_level}</span>
                              {plan.mentor_name && <span>👤 Mentor: {plan.mentor_name}</span>}
                            </div>

                            <div className="onboarding-progress-bar-wrapper">
                              <div
                                className={`onboarding-progress-bar-fill ${plan.progress === 100 ? "completed" : ""}`}
                                style={{ width: `${plan.progress}%` }}
                              />
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", color: "#64748b" }}>
                              <span>Progress</span>
                              <strong>{plan.progress}%</strong>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Right Column: Detailed 30-60-90 Day Roadmap */}
                <div className="onboarding-detail-panel">
                  {!selectedPlan ? (
                    <div className="onboarding-empty-state" style={{ padding: "64px 20px" }}>
                      <span className="onboarding-empty-icon">✨</span>
                      <p className="onboarding-empty-title">Select an employee to view their tailored roadmap</p>
                      <p className="onboarding-empty-desc">Or generate an AI-tailored plan based on role, skills, and department.</p>
                    </div>
                  ) : (
                    <>
                      {/* Header & Meta */}
                      <div className="onboarding-detail-header">
                        <div className="onboarding-employee-hero">
                          <div className="onboarding-employee-avatar">
                            {(selectedPlan.employee_name || "E").slice(0, 2).toUpperCase()}
                          </div>
                          <div className="onboarding-employee-info">
                            <h2>{selectedPlan.employee_name || `Employee #${selectedPlan.employee_id}`}</h2>
                            <p>
                              <strong>{selectedPlan.role_title}</strong>
                              <span>•</span>
                              <span>{selectedPlan.department}</span>
                              <span>•</span>
                              <span>Level: {selectedPlan.experience_level}</span>
                              {selectedPlan.mentor_name && (
                                <>
                                  <span>•</span>
                                  <span>Mentor: {selectedPlan.mentor_name}</span>
                                </>
                              )}
                            </p>
                          </div>
                        </div>

                        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                          {authUser?.role !== "employee" && (
                            <>
                              <button
                                className="secondary-button"
                                style={{ fontSize: "12px", padding: "6px 12px" }}
                                onClick={() => {
                                  setTaskForm({
                                    phase: activePhaseTab,
                                    title: "",
                                    description: "",
                                    category: "Technical",
                                    due_day: activePhaseTab === "day_30" ? "30" : activePhaseTab === "day_60" ? "60" : "90",
                                  });
                                  setTaskFormError("");
                                  setShowAddTaskModal(true);
                                }}
                              >
                                + Add Task
                              </button>
                              <button
                                className="secondary-button"
                                style={{ fontSize: "12px", padding: "6px 12px", color: "#dc2626", borderColor: "#fecaca" }}
                                onClick={() => handleDeletePlan(selectedPlan.id)}
                              >
                                Reset Plan
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* AI Personalization Insight Note */}
                      {selectedPlan.ai_summary && (
                        <div className="onboarding-ai-insight-box">
                          <span className="onboarding-ai-sparkle-icon">🤖</span>
                          <div className="onboarding-ai-insight-content">
                            <h4>AI Tailoring Blueprint &amp; Rationale</h4>
                            <p>{selectedPlan.ai_summary}</p>
                          </div>
                        </div>
                      )}

                      {/* Milestones Target Dates */}
                      <div className="onboarding-milestones-row">
                        <div className="onboarding-milestone-pill">
                          <span className="onboarding-milestone-phase">Day 30 Checkpoint</span>
                          <span className="onboarding-milestone-date">{formatDate(selectedPlan.target_date_30)}</span>
                        </div>
                        <div className="onboarding-milestone-pill">
                          <span className="onboarding-milestone-phase">Day 60 Midpoint</span>
                          <span className="onboarding-milestone-date">{formatDate(selectedPlan.target_date_60)}</span>
                        </div>
                        <div className="onboarding-milestone-pill">
                          <span className="onboarding-milestone-phase">Day 90 Graduation</span>
                          <span className="onboarding-milestone-date">{formatDate(selectedPlan.target_date_90)}</span>
                        </div>
                      </div>

                      {/* Phase Selector Tabs */}
                      <div className="onboarding-phases-tabs">
                        <button
                          className={`onboarding-phase-tab ${activePhaseTab === "day_30" ? "active" : ""}`}
                          onClick={() => setActivePhaseTab("day_30")}
                        >
                          <span>Phase 1: Day 1–30 (Foundation &amp; Immersion)</span>
                          <span className="onboarding-tab-counter">
                            {selectedPlan.tasks.filter((t) => t.phase === "day_30" && t.is_completed).length} /{" "}
                            {selectedPlan.tasks.filter((t) => t.phase === "day_30").length}
                          </span>
                        </button>
                        <button
                          className={`onboarding-phase-tab ${activePhaseTab === "day_60" ? "active" : ""}`}
                          onClick={() => setActivePhaseTab("day_60")}
                        >
                          <span>Phase 2: Day 31–60 (Autonomy &amp; Integration)</span>
                          <span className="onboarding-tab-counter">
                            {selectedPlan.tasks.filter((t) => t.phase === "day_60" && t.is_completed).length} /{" "}
                            {selectedPlan.tasks.filter((t) => t.phase === "day_60").length}
                          </span>
                        </button>
                        <button
                          className={`onboarding-phase-tab ${activePhaseTab === "day_90" ? "active" : ""}`}
                          onClick={() => setActivePhaseTab("day_90")}
                        >
                          <span>Phase 3: Day 61–90 (Impact &amp; Leadership)</span>
                          <span className="onboarding-tab-counter">
                            {selectedPlan.tasks.filter((t) => t.phase === "day_90" && t.is_completed).length} /{" "}
                            {selectedPlan.tasks.filter((t) => t.phase === "day_90").length}
                          </span>
                        </button>
                      </div>

                      {/* Task Checklist for Active Phase */}
                      <div className="onboarding-tasks-container">
                        {activePhaseTasks.length === 0 ? (
                          <div className="profile-empty">No milestone tasks defined for this phase yet. Click "+ Add Task" to add one.</div>
                        ) : (
                          activePhaseTasks.map((task) => (
                            <div key={task.id} className={`onboarding-task-card ${task.is_completed ? "completed" : ""}`}>
                              <input
                                type="checkbox"
                                className="onboarding-task-checkbox"
                                checked={task.is_completed}
                                onChange={() => handleToggleTask(task.id, task.is_completed)}
                              />
                              <div className="onboarding-task-body">
                                <div className="onboarding-task-title-row">
                                  <span className="onboarding-task-title">{task.title}</span>
                                  <span className={`category-tag ${task.category}`}>{task.category}</span>
                                  <span className="onboarding-task-due">Target: Day {task.due_day}</span>
                                  {task.completed_at && (
                                    <span style={{ fontSize: "11px", color: "#10b981", fontWeight: 600 }}>
                                      ✓ Done {formatDate(task.completed_at)}
                                    </span>
                                  )}
                                </div>
                                {task.description && <p className="onboarding-task-desc">{task.description}</p>}
                              </div>

                              {authUser?.role !== "employee" && (
                                <button
                                  className="table-action-button delete-action"
                                  style={{ alignSelf: "center" }}
                                  onClick={() => handleDeleteTask(task.id)}
                                  title="Delete task"
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          
            {/* Generate AI Onboarding Roadmap Modal */}
            {showAiGenerateModal && (
              <div
                role="presentation"
                onMouseDown={(event) => {
                  if (event.target === event.currentTarget && !generatingAi) {
                    setShowAiGenerateModal(false);
                  }
                }}
                style={{
                  position: "fixed",
                  inset: 0,
                  zIndex: 9999,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "20px",
                  background: "rgba(15,23,42,0.58)",
                  overflowY: "auto"
                }}
              >
                <form
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="onboarding-generate-title"
                  onSubmit={handleGenerateAiPlan}
                  onMouseDown={(event) => event.stopPropagation()}
                  style={{
                    background: "#ffffff",
                    color: "#172033",
                    borderRadius: "16px",
                    padding: "24px",
                    width: "100%",
                    maxWidth: "650px",
                    maxHeight: "90vh",
                    overflowY: "auto",
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))",
                    gap: "16px"
                  }}
                >
                  <div style={{ gridColumn: "1 / -1", display: "flex", justifyContent: "space-between", gap: "12px" }}>
                    <div>
                      <div style={{ color: "#6d4aff", fontSize: "12px", fontWeight: 700 }}>AI ONBOARDING</div>
                      <h2 id="onboarding-generate-title">Generate Onboarding Roadmap</h2>
                      <p style={{ color: "#64748b", fontSize: "13px" }}>Create a tailored 30-60-90 day onboarding journey.</p>
                    </div>
                    <button type="button" aria-label="Close" disabled={generatingAi} onClick={() => setShowAiGenerateModal(false)}>×</button>
                  </div>

                  <div>
                    <label htmlFor="onboarding-employee">Select Employee *</label>
                    <select
                      id="onboarding-employee"
                      required
                      value={aiForm.employee_id}
                      disabled={generatingAi || employees.length === 0}
                      onChange={(event) => setAiForm((prev) => ({ ...prev, employee_id: event.target.value }))}
                      style={{ display: "block", width: "100%", padding: "10px", marginTop: "6px" }}
                    >
                      <option value="">Choose an employee</option>
                      {employees.map((employee) => (
                        <option key={employee.id} value={String(employee.id)}>
                          {employee.full_name} — {employee.designation}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="onboarding-experience">Experience Level *</label>
                    <select
                      id="onboarding-experience"
                      required
                      value={aiForm.experience_level}
                      disabled={generatingAi}
                      onChange={(event) => setAiForm((prev) => ({ ...prev, experience_level: event.target.value }))}
                      style={{ display: "block", width: "100%", padding: "10px", marginTop: "6px" }}
                    >
                      <option value="Entry-Level">Entry-Level</option>
                      <option value="Mid-Level">Mid-Level</option>
                      <option value="Senior">Senior</option>
                      <option value="Lead / Executive">Lead / Executive</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="onboarding-mentor">Mentor Name</label>
                    <input
                      id="onboarding-mentor"
                      value={aiForm.mentor_name}
                      disabled={generatingAi}
                      onChange={(event) => setAiForm((prev) => ({ ...prev, mentor_name: event.target.value }))}
                      style={{ display: "block", width: "100%", padding: "10px", marginTop: "6px", boxSizing: "border-box" }}
                    />
                  </div>

                  <div>
                    <label htmlFor="onboarding-focus">Skills &amp; Focus Areas</label>
                    <textarea
                      id="onboarding-focus"
                      rows={3}
                      value={aiForm.focus_areas}
                      disabled={generatingAi}
                      placeholder="Excel, communication, HR operations..."
                      onChange={(event) => setAiForm((prev) => ({ ...prev, focus_areas: event.target.value }))}
                      style={{ display: "block", width: "100%", padding: "10px", marginTop: "6px", boxSizing: "border-box" }}
                    />
                  </div>

                  <div style={{ gridColumn: "1 / -1" }}>
                    <label htmlFor="onboarding-notes">Additional Onboarding Notes</label>
                    <textarea
                      id="onboarding-notes"
                      rows={3}
                      value={aiForm.custom_notes}
                      disabled={generatingAi}
                      placeholder="Responsibilities, training needs, priorities..."
                      onChange={(event) => setAiForm((prev) => ({ ...prev, custom_notes: event.target.value }))}
                      style={{ display: "block", width: "100%", padding: "10px", marginTop: "6px", boxSizing: "border-box" }}
                    />
                  </div>

                  {employees.length === 0 && (
                    <p style={{ gridColumn: "1 / -1", color: "#b45309" }}>No employees found. Add an employee first.</p>
                  )}

                  {aiFormError && (
                    <p role="alert" style={{ gridColumn: "1 / -1", color: "#b91c1c" }}>{aiFormError}</p>
                  )}

                  <div style={{ gridColumn: "1 / -1", display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                    <button type="button" disabled={generatingAi} onClick={() => setShowAiGenerateModal(false)}>
                      Cancel
                    </button>
                    <button type="submit" disabled={generatingAi || employees.length === 0}>
                      {generatingAi ? "Generating..." : "Generate Roadmap"}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </section>


          {/* ==================================================
              RECRUITMENT HUB
              ================================================== */}

          <section className={`recruitment-section view-section ${activeView === "recruitment" ? "view-section-active" : "view-section-hidden"}`}>
            <div className="panel recruitment-overview">
              <div className="panel-header recruitment-header">
                <div>
                  <h2>Recruitment Hub</h2>
                  <p>Candidate pipeline and hiring analytics based on recorded recruitment data</p>
                </div>
                <div className="recruitment-header-actions">
                  <input
                    ref={candidateFileInputRef}
                    className="hidden-file-input"
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleCandidateCsvUpload}
                  />
                  <button className="secondary-button" onClick={downloadCandidateTemplate}>Template</button>
                  <button className="secondary-button" onClick={openCandidateFilePicker}>Import CSV</button>
                  <button className="add-button" onClick={openAddCandidateModal}>+ Add Candidate</button>
                </div>
              </div>

              <div className="recruitment-kpi-grid">
                <div className="recruitment-kpi"><span>Total Candidates</span><strong>{analytics.recruitment.total_candidates}</strong><small>Recorded applicants</small></div>
                <div className="recruitment-kpi"><span>Open Pipeline</span><strong>{analytics.recruitment.open_pipeline}</strong><small>Applied to offer</small></div>
                <div className="recruitment-kpi"><span>Hired</span><strong>{analytics.recruitment.hired_candidates}</strong><small>Recorded hires</small></div>
                <div className="recruitment-kpi"><span>Avg. Time to Hire</span><strong>{analytics.recruitment.average_time_to_hire_days === null ? "—" : `${analytics.recruitment.average_time_to_hire_days} d`}</strong><small>Hired candidates with dates</small></div>
                <div className="recruitment-kpi"><span>Hire Conversion</span><strong>{analytics.recruitment.hire_conversion_rate}%</strong><small>Hires / recorded candidates</small></div>
              </div>

              <div className="recruitment-analytics-grid">
                <div>
                  <h3>Pipeline by stage</h3>
                  <div className="pipeline-grid">
                    {Object.entries(analytics.recruitment.stage_breakdown).map(([stage, count]) => (
                      <div className="pipeline-stage" key={stage}>
                        <div><span>{stage}</span><strong>{count}</strong></div>
                        <div className="bar-track"><div className="bar-fill blue-fill" style={{ width: `${Math.min(100, Math.max(0, (count / Math.max(1, analytics.recruitment.total_candidates)) * 100))}%` }} /></div>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <h3>Application trend</h3>
                  <div className="trend-list recruitment-trend-list">
                    {analytics.recruitment.monthly_applications.map((item) => (
                      <div className="chart-item" key={item.month}>
                        <div className="chart-item-top"><span>{item.label}</span><strong>{item.count}</strong></div>
                        <div className="bar-track"><div className="bar-fill purple-fill" style={{ width: `${Math.min(100, Math.max(0, (item.count / Math.max(1, ...analytics.recruitment.monthly_applications.map((x) => x.count))) * 100))}%` }} /></div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="funnel-intelligence">
                <div className="funnel-intelligence-header">
                  <div>
                    <h3>Funnel Intelligence</h3>
                    <p>Current-stage funnel reach and source-level hiring signals</p>
                  </div>
                  <span className="funnel-scope-badge">{analytics.recruitment.funnel_intelligence.eligible_candidate_count} in funnel</span>
                </div>

                <div className="funnel-intelligence-grid">
                  <div>
                    <div className="funnel-stage-list">
                      {Object.entries(analytics.recruitment.funnel_intelligence.stage_reach).map(([stage, count]) => (
                        <div className="funnel-stage-row" key={stage}>
                          <div className="funnel-stage-row-top">
                            <span>{stage}</span>
                            <strong>{count}</strong>
                          </div>
                          <div className="bar-track">
                            <div
                              className="bar-fill blue-fill"
                              style={{
                                width: `${Math.min(100, Math.max(0, (count / Math.max(1, analytics.recruitment.funnel_intelligence.eligible_candidate_count)) * 100))}%`,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="conversion-list">
                      {Object.entries(analytics.recruitment.funnel_intelligence.stage_conversion).map(([transition, rate]) => (
                        <div className="conversion-item" key={transition}>
                          <span>{transition}</span>
                          <strong>{rate === null ? "—" : `${rate}%`}</strong>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h4>Funnel signal</h4>
                    {analytics.recruitment.funnel_intelligence.largest_drop && analytics.recruitment.funnel_intelligence.largest_drop.drop_count > 0 ? (
                      <div className="funnel-signal-card attention">
                        <strong>Largest recorded drop</strong>
                        <span>
                          {analytics.recruitment.funnel_intelligence.largest_drop.from_stage} → {analytics.recruitment.funnel_intelligence.largest_drop.to_stage}
                        </span>
                        <small>
                          {analytics.recruitment.funnel_intelligence.largest_drop.drop_count} candidate(s) · {analytics.recruitment.funnel_intelligence.largest_drop.drop_rate}% drop
                        </small>
                      </div>
                    ) : (
                      <div className="funnel-signal-card">
                        <strong>No material funnel drop detected</strong>
                        <small>More stage history is needed for deeper conversion analysis.</small>
                      </div>
                    )}

                    <h4 className="source-effectiveness-title">Source effectiveness</h4>
                    <div className="source-effectiveness-list">
                      {Object.entries(analytics.recruitment.funnel_intelligence.source_effectiveness).map(([source, details]) => (
                        <div className="source-effectiveness-item" key={source}>
                          <div>
                            <span>{source}</span>
                            <small>{details.hires} hire(s) / {details.candidates} candidate(s)</small>
                          </div>
                          <strong>{details.hire_rate}%</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="funnel-insights">
                  {analytics.recruitment.funnel_intelligence.insights.map((insight) => (
                    <div className={`funnel-insight ${insight.type}`} key={`${insight.title}-${insight.message}`}>
                      <strong>{insight.title}</strong>
                      <span>{insight.message}</span>
                    </div>
                  ))}
                </div>

                <p className="analytics-note">Funnel reach uses the candidate's current recorded stage. Rejected and withdrawn records are excluded because HumaveliOS does not yet store full stage-history events.</p>
              </div>

              <div className="recruitment-breakdowns">
                <div><h3>Candidate sources</h3>{Object.keys(analytics.recruitment.source_breakdown).length ? Object.entries(analytics.recruitment.source_breakdown).map(([source,count]) => <div className="breakdown-line" key={source}><span>{source}</span><strong>{count}</strong></div>) : <div className="profile-empty">No recruitment source data recorded yet.</div>}</div>
                <div><h3>Hiring departments</h3>{Object.keys(analytics.recruitment.department_breakdown).length ? Object.entries(analytics.recruitment.department_breakdown).map(([department,count]) => <div className="breakdown-line" key={department}><span>{department}</span><strong>{count}</strong></div>) : <div className="profile-empty">No department data recorded yet.</div>}</div>
              </div>

              <p className="analytics-note">Recruitment metrics are based only on candidate records stored in HumaveliOS. No applicant, hire, or conversion data is inferred.</p>
            </div>

            <div className="panel candidate-panel">
              <div className="panel-header">
                <div>
                  <h2>Candidate Pipeline</h2>
                  <p>Manage and track candidate progress</p>
                </div>
                <span className="employee-count">{candidates.length} recorded</span>
              </div>
              <div className="table-container">
                <table>
                  <thead><tr><th>Candidate</th><th>Role</th><th>Department</th><th>Source</th><th>Stage</th><th>Applied</th><th>Actions</th></tr></thead>
                  <tbody>
                    {candidates.length ? candidates.map((candidate) => (
                      <tr key={candidate.id}>
                        <td><div className="employee-cell"><div className="avatar">{displayText(candidate.full_name, "?").charAt(0).toUpperCase()}</div><div><div className="employee-name">{displayText(candidate.full_name, "Unnamed candidate")}</div><div className="employee-meta">{displayText(candidate.candidate_id, "No ID")} · {displayText(candidate.email, "No email")}</div></div></div></td>
                        <td>{displayText(candidate.role)}</td><td>{displayText(candidate.department)}</td><td>{displayText(candidate.source)}</td>
                        <td><span className={`candidate-stage stage-${candidate.stage.toLowerCase().replace(/[^a-z]+/g, "-")}`}>{candidate.stage}</span></td>
                        <td>{formatDate(candidate.applied_date)}</td>
                        <td><div className="row-actions"><button className="view-button" onClick={() => openEditCandidateModal(candidate)}>Edit</button><button className="delete-button" onClick={() => handleDeleteCandidate(candidate)} disabled={deletingCandidateId === candidate.id}>{deletingCandidateId === candidate.id ? "Deleting..." : "Delete"}</button></div></td>
                      </tr>
                    )) : <tr><td colSpan={7} className="empty-state">No candidates recorded yet. Add a candidate to start building your recruitment analytics.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* ==================================================
              EMPLOYEE MANAGEMENT
              ================================================== */}

      {/* ======================================================
          PERFORMANCE & GOALS
          ====================================================== */}

      <section className={`panel view-section ${activeView === "goals" ? "view-section-active" : "view-section-hidden"}`}>
        <div className="panel-header">
          <div>
            <h2>Performance &amp; Goals</h2>
            <p>Track employee goals, progress, priorities and performance cycles.</p>
          </div>

          <div className="management-actions">
            <span className="employee-count">
              {goals.length} goal{goals.length === 1 ? "" : "s"}
            </span>

            {(authUser?.role === "admin" ||
              authUser?.role === "hr" ||
              authUser?.role === "manager") && (
              <button
                type="button"
                className="add-button"
                onClick={openGoalModal}
              >
                + Create Goal
              </button>
            )}
          </div>
        </div>

        {goalsError && (
          <div className="error-message compact-error">
            <strong>Performance goals</strong>
            <span>{goalsError}</span>
            <button type="button" onClick={() => setGoalsError("")}>
              Dismiss
            </button>
          </div>
        )}

        {goalsLoading ? (
          <div className="empty-state">
            Loading performance goals...
          </div>
        ) : (
          <>
            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-card-top">
                  <span>Total Goals</span>
                  <div className="stat-icon blue">◎</div>
                </div>
                <strong>{goals.length}</strong>
                <small>Recorded performance goals</small>
              </div>

              <div className="stat-card">
                <div className="stat-card-top">
                  <span>Completed</span>
                  <div className="stat-icon green">✓</div>
                </div>
                <strong>
                  {goals.filter((goal) => goal.status === "Completed").length}
                </strong>
                <small>Goals completed</small>
              </div>

              <div className="stat-card">
                <div className="stat-card-top">
                  <span>In Progress</span>
                  <div className="stat-icon orange">↗</div>
                </div>
                <strong>
                  {goals.filter((goal) => goal.status === "In Progress").length}
                </strong>
                <small>Goals currently progressing</small>
              </div>

              <div className="stat-card">
                <div className="stat-card-top">
                  <span>Average Progress</span>
                  <div className="stat-icon blue">%</div>
                </div>
                <strong>
                  {goals.length
                    ? `${Math.round(
                        goals.reduce(
                          (total, goal) => total + goal.progress,
                          0
                        ) / goals.length
                      )}%`
                    : "0%"}
                </strong>
                <small>Across recorded goals</small>
              </div>
            </div>

            {goals.length === 0 ? (
              <div className="empty-state">
                <strong>No performance goals recorded yet.</strong>
                <span>
                  Create goals for employees to start tracking performance
                  progress in HumaveliOS.
                </span>
              </div>
            ) : (
              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>Goal</th>
                      <th>Employee</th>
                      <th>Category</th>
                      <th>Cycle</th>
                      <th>Priority</th>
                      <th>Progress</th>
                      <th>Status</th>
                      <th>Due Date</th>
                      <th>Actions</th>
                    </tr>
                  </thead>

                  <tbody>
                    {goals.map((goal) => {
                      const employee = employees.find(
                        (item) => item.id === goal.employee_id
                      );

                      return (
                        <tr key={goal.id}>
                          <td>
                            <strong>{goal.title}</strong>

                            {goal.description && (
                              <div className="table-secondary-text">
                                {goal.description}
                              </div>
                            )}
                          </td>

                          <td>
                            {employee
                              ? displayText(employee.full_name)
                              : `Employee #${goal.employee_id}`}
                          </td>

                          <td>{displayText(goal.category)}</td>
                          <td>{displayText(goal.cycle)}</td>

                          <td>
                            <span
                              className={`status-badge ${goal.priority.toLowerCase()}`}
                            >
                              {goal.priority}
                            </span>
                          </td>

                          <td>
                            <div className="goal-progress-cell">
                              <div className="goal-progress-track">
                                <div
                                  className="goal-progress-fill"
                                  style={{
                                    width: `${Math.max(
                                      0,
                                      Math.min(100, goal.progress)
                                    )}%`,
                                  }}
                                />
                              </div>
                              <strong>{goal.progress}%</strong>
                            </div>
                          </td>

                          <td>
                            <span
                              className={`status-badge ${goal.status
                                .toLowerCase()
                                .replace(/\s+/g, "-")}`}
                            >
                              {goal.status}
                            </span>
                          </td>

                          <td>
                            {goal.due_date
                              ? formatDate(goal.due_date)
                              : "No due date"}
                          </td>

                          <td>
                            <div className="row-actions">
                              <button
                                type="button"
                                className="edit-button"
                                onClick={() => openEditGoalModal(goal)}
                              >
                                Edit
                              </button>

                              {(authUser?.role === "admin" ||
                                authUser?.role === "hr" ||
                                authUser?.role === "manager") && (
                                <button
                                  type="button"
                                  className="delete-button"
                                  onClick={() => handleGoalDelete(goal.id)}
                                  disabled={deletingGoalId === goal.id}
                                >
                                  {deletingGoalId === goal.id
                                    ? "Deleting..."
                                    : "Delete"}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>
          <section className={`panel view-section ${activeView === "audit" ? "view-section-active" : "view-section-hidden"}`}>
            <div className="panel-header">
              <div>
                <h2>Activity Logs</h2>
                <p>Read-only administrative history for authentication and workspace changes.</p>
              </div>
              <span className="employee-count">{auditLogs.length} recorded</span>
            </div>

            {auditError && (
              <div className="error-message compact-error">
                <strong>Activity logs</strong>
                <span>{auditError}</span>
                <button type="button" onClick={() => setAuditError("")}>Dismiss</button>
              </div>
            )}

            <div className="filters">
              <div className="search-box">
                <span>⌕</span>
                <input
                  type="text"
                  placeholder="Search user, action, target or details..."
                  value={auditSearch}
                  onChange={(event) => setAuditSearch(event.target.value)}
                />
              </div>

              <select value={auditModuleFilter} onChange={(event) => setAuditModuleFilter(event.target.value)}>
                <option value="All">All Modules</option>
                {auditModules.map((module) => <option value={module} key={module}>{module}</option>)}
              </select>

              <select value={auditActionFilter} onChange={(event) => setAuditActionFilter(event.target.value)}>
                <option value="All">All Actions</option>
                {auditActions.map((action) => <option value={action} key={action}>{action}</option>)}
              </select>

              <button type="button" className="secondary-button" onClick={loadAuditLogs} disabled={auditLoading}>
                {auditLoading ? "Loading..." : "Refresh Logs"}
              </button>
            </div>

            <div className="audit-summary">
              <div>
                <strong>{filteredAuditLogs.length}</strong>
                <span>activity record{filteredAuditLogs.length === 1 ? "" : "s"} shown</span>
              </div>
              <span>Page {Math.min(auditPage, auditTotalPages)} of {auditTotalPages}</span>
            </div>

            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Date / Time</th>
                    <th>User</th>
                    <th>Action</th>
                    <th>Module</th>
                    <th>Target</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedAuditLogs.length ? paginatedAuditLogs.map((log) => (
                    <tr key={log.id}>
                      <td>
                        <div className="audit-datetime">
                          <strong>{formatDateTime(log.created_at).split(",")[0]}</strong>
                          <span>{formatDateTime(log.created_at).split(",").slice(1).join(",").trim()}</span>
                        </div>
                      </td>
                      <td>
                        <div className="employee-cell">
                          <div className="avatar">{displayText(log.actor_email, "?").charAt(0).toUpperCase()}</div>
                          <div>
                            <div className="employee-name">{displayText(log.actor_email, "System")}</div>
                            <div className="employee-meta">{log.actor_user_id ? `User #${log.actor_user_id}` : "System activity"}</div>
                          </div>
                        </div>
                      </td>
                      <td><span className={getAuditActionClass(log.action)}>{log.action.replace(/_/g, " ")}</span></td>
                      <td><span className="audit-module">{displayText(log.module)}</span></td>
                      <td>{log.target_type ? <span className="audit-target">{log.target_type}{log.target_id ? ` #${log.target_id}` : ""}</span> : "—"}</td>
                      <td><span className="audit-details">{displayText(log.details)}</span></td>
                    </tr>
                  )) : (
                    <tr>
                      <td colSpan={6} className="empty-state">
                        {auditLoading ? "Loading activity history..." : "No activity records match the current filters."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {filteredAuditLogs.length > 0 && (
              <div className="audit-pagination">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setAuditPage((page) => Math.max(1, page - 1))}
                  disabled={auditPage <= 1 || auditLoading}
                >
                  Previous
                </button>
                <div className="audit-page-numbers">
                  {Array.from({ length: auditTotalPages }, (_, index) => index + 1)
                    .slice(
                      Math.max(0, Math.min(auditPage - 3, auditTotalPages - 5)),
                      Math.min(auditTotalPages, Math.max(5, auditPage + 2))
                    )
                    .map((page) => (
                      <button
                        type="button"
                        key={page}
                        className={page === auditPage ? "audit-page-button active" : "audit-page-button"}
                        onClick={() => setAuditPage(page)}
                      >
                        {page}
                      </button>
                    ))}
                </div>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setAuditPage((page) => Math.min(auditTotalPages, page + 1))}
                  disabled={auditPage >= auditTotalPages || auditLoading}
                >
                  Next
                </button>
              </div>
            )}

            <div className="role-permission-note">
              <strong>Audit policy</strong>
              <span>Activity Logs are read-only and available only to administrators. Password values are never stored in the activity details.</span>
            </div>
          </section>

          <section className={`panel users-panel view-section ${activeView === "users" ? "view-section-active" : "view-section-hidden"}`}>
            <div className="panel-header"><div><h2>Users & Roles</h2><p>Create accounts and control access to HumaveliOS modules.</p></div><button type="button" className="save-button" onClick={() => { setUserError(""); setUserForm({ ...EMPTY_USER_FORM }); setShowUserModal(true); }}>+ Add User</button></div>
            {userError && <div className="error-message compact-error"><strong>User management</strong><span>{userError}</span><button type="button" onClick={() => setUserError("")}>Dismiss</button></div>}
            <div className="role-summary-grid">
              {USER_ROLES.map((role) => <div className="role-summary-card" key={role}><span>{role}</span><strong>{users.filter((user) => user.role === role && user.is_active).length}</strong><small>active users</small></div>)}
            </div>
            <div className="users-table-wrap">
              <table className="users-table"><thead><tr><th>Email</th><th>Role</th><th>Employee Profile</th><th>Status</th><th>Created</th><th>Actions</th></tr></thead><tbody>
                {users.map((user) => <tr key={user.id}><td><strong>{user.email}</strong></td><td><select value={user.role} disabled={user.email === authUser?.email} onChange={(event) => updateUser(user, { role: event.target.value })}>{USER_ROLES.map((role) => <option key={role} value={role}>{role}</option>)}</select></td><td><select className="user-employee-select" value={user.employee_id ?? ""} disabled={user.role !== "employee" || user.email === authUser?.email} onChange={(event) => linkUserEmployee(user, event.target.value)}><option value="">Not linked</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.full_name} · {employee.employee_id}</option>)}</select></td><td><span className={`status-pill ${user.is_active ? "active" : "inactive"}`}>{user.is_active ? "Active" : "Inactive"}</span></td><td>{new Date(user.created_at).toLocaleDateString()}</td><td><div className="row-actions"><button type="button" className="table-action-button" disabled={user.email === authUser?.email || userDeletingId === user.id} onClick={() => updateUser(user, { is_active: !user.is_active })}>{user.is_active ? "Deactivate" : "Activate"}</button><button type="button" className="delete-button" disabled={user.email === authUser?.email || userDeletingId === user.id} onClick={() => deleteUser(user)}>{userDeletingId === user.id ? "Deleting..." : "Delete"}</button></div></td></tr>)}
                {users.length === 0 && <tr><td colSpan={6}><div className="empty-chart">No users available.</div></td></tr>}
              </tbody></table>
            </div>
            <div className="role-permission-note"><strong>Access model</strong><span><b>Admin</b>: full access + user management · <b>HR</b>: employees, analytics, recruitment and lifecycle · <b>Manager</b>: overview, employees and people analytics · <b>Employee</b>: personal profile only.</span></div>
          </section>

          <section className={`view-section ${activeView === "friction" ? "view-section-active" : "view-section-hidden"}`}>
        {activeView === "friction" ? (
          <PeopleFrictionRadar
            apiBaseUrl={API_URL}
            authToken={typeof window !== "undefined" ? localStorage.getItem(AUTH_TOKEN_KEY) : null}
            userRole={authUser?.role ?? null}
          />
        ) : null}
      </section>

      <section className={`panel employee-panel view-section ${activeView === "employees" ? "view-section-active" : "view-section-hidden"}`}>

            <div className="employee-panel-header">

              <div>

                <h2>
                  Employee Management
                </h2>

                <p>
                  Search and filter your workforce
                </p>

              </div>


              <div className="management-actions">

                <span className="employee-count">
                  {
                    filteredEmployees.length
                  }{" "}
                  of{" "}
                  {
                    employees.length
                  }
                </span>


                <button
                  className="add-button"
                  onClick={
                    openAddModal
                  }
                >
                  + Add Employee
                </button>

              </div>

            </div>


            {/* FILTERS */}

            <div className="filters">

              <div className="search-box">

                <span><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg></span>

                <input
                  type="text"
                  placeholder="Search by name, ID, email, role or skill..."
                  value={
                    search
                  }
                  onChange={
                    (event) =>
                      setSearch(
                        event.target.value
                      )
                  }
                />

              </div>


              <select
                value={
                  departmentFilter
                }
                onChange={
                  (event) =>
                    setDepartmentFilter(
                      event.target.value
                    )
                }
              >

                <option value="All">
                  All Departments
                </option>

                {
                  departments.map(
                    (department) => (

                      <option
                        key={
                          department
                        }
                        value={
                          department
                        }
                      >
                        {
                          department
                        }
                      </option>

                    )
                  )
                }

              </select>


              <select
                value={
                  statusFilter
                }
                onChange={
                  (event) =>
                    setStatusFilter(
                      event.target.value
                    )
                }
              >

                <option value="All">
                  All Status
                </option>

                <option value="Active">
                  Active
                </option>

                <option value="Inactive">
                  Inactive
                </option>

              </select>

            </div>


            {/* TABLE */}

            <div className="table-container">

              <table>

                <thead>

                  <tr>

                    <th>
                      Employee
                    </th>

                    <th>
                      Department
                    </th>

                    <th>
                      Designation
                    </th>

                    <th>
                      Location
                    </th>

                    <th>
                      Performance
                    </th>

                    <th>
                      Status
                    </th>

                    <th>
                      Actions
                    </th>

                  </tr>

                </thead>


                <tbody>

                  {
                    filteredEmployees.length >
                    0 ? (

                      filteredEmployees.map(
                        (employee) => (

                          <tr
                            key={
                              employee.id
                            }
                          >

                            <td>

                              <div className="employee-cell">

                                <div className="avatar">
                                  {
                                    displayText(employee.full_name, "?")
                                      .charAt(0)
                                      .toUpperCase()
                                  }
                                </div>


                                <div>

                                  <div className="employee-name">
                                    {
                                      displayText(employee.full_name, "Unnamed employee")
                                    }
                                  </div>

                                  <div className="employee-meta">
                                    {
                                      displayText(employee.employee_id, "No ID")
                                    }{" "}
                                    ·{" "}
                                    {
                                      displayText(employee.email, "No email")
                                    }
                                  </div>

                                </div>

                              </div>

                            </td>


                            <td>
                              {
                                displayText(employee.department)
                              }
                            </td>


                            <td>
                              {
                                displayText(employee.designation)
                              }
                            </td>


                            <td>
                              {
                                displayText(employee.location)
                              }
                            </td>


                            <td>

                              <span className="performance">
                                {
                                  displayPerformance(employee.performance_score)
                                }
                              </span>

                            </td>


                            <td>

                              <span
                                className={
                                  employee.is_active
                                    ? "status active"
                                    : "status inactive"
                                }
                              >
                                {
                                  employee.is_active
                                    ? "Active"
                                    : "Inactive"
                                }
                              </span>

                            </td>


                            <td>

                              <div className="row-actions">

                                <button
                                  className="view-button"
                                  onClick={() =>
                                    openEmployeeProfile(employee)
                                  }
                                >
                                  View
                                </button>

                                <button
                                  className="edit-button"
                                  onClick={
                                    () =>
                                      openEditModal(
                                        employee
                                      )
                                  }
                                >
                                  Edit
                                </button>


                                <button
                                  className="delete-button"
                                  onClick={
                                    () =>
                                      handleDelete(
                                        employee
                                      )
                                  }
                                  disabled={
                                    deletingId ===
                                    employee.id
                                  }
                                >
                                  {
                                    deletingId ===
                                    employee.id
                                      ? "Deleting..."
                                      : "Delete"
                                  }
                                </button>

                              </div>

                            </td>

                          </tr>

                        )
                      )

                    ) : (

                      <tr>

                        <td
                          colSpan={
                            7
                          }
                          className="empty-state"
                        >
                          No employees match your current search or filters.
                        </td>

                      </tr>

                    )
                  }

                </tbody>

              </table>

            </div>

          </section>

        </>

      )}


      {/* ======================================================
          CANDIDATE CSV IMPORT MODAL
          ====================================================== */}

      {showUserModal && (
        <div className="modal-overlay" onMouseDown={() => !userSaving && setShowUserModal(false)}>
          <div className="modal small-modal" onMouseDown={(event) => event.stopPropagation()}>
            <div className="modal-header"><div><span className="eyebrow">Administration</span><h2>Create User</h2><p>Create a login account with a role and temporary password.</p></div><button type="button" className="close-button" onClick={() => setShowUserModal(false)} disabled={userSaving}>×</button></div>
            <form className="form-grid" onSubmit={saveUser}>
              <div className="form-field"><label>Email</label><input type="email" required value={userForm.email} onChange={(event) => setUserForm((current) => ({ ...current, email: event.target.value }))} /></div>
              <div className="form-field"><label>Role</label><select value={userForm.role} onChange={(event) => setUserForm((current) => ({ ...current, role: event.target.value, employee_id: event.target.value === "employee" ? current.employee_id : "" }))}>{USER_ROLES.map((role) => <option key={role} value={role}>{role}</option>)}</select></div>
              {userForm.role === "employee" && <div className="form-field"><label>Link employee profile</label><select value={userForm.employee_id} onChange={(event) => setUserForm((current) => ({ ...current, employee_id: event.target.value }))}><option value="">No profile linked yet</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.full_name} · {employee.employee_id}</option>)}</select></div>}
              <div className="form-field full-field"><label>Temporary password</label><input type="password" required minLength={8} value={userForm.password} onChange={(event) => setUserForm((current) => ({ ...current, password: event.target.value }))} placeholder="At least 8 characters" /></div>
              {userError && <div className="form-error full-field">{userError}</div>}
              <div className="modal-actions field-wide"><button type="button" className="cancel-button" onClick={() => setShowUserModal(false)} disabled={userSaving}>Cancel</button><button type="submit" className="save-button" disabled={userSaving}>{userSaving ? "Creating..." : "Create User"}</button></div>
            </form>
          </div>
        </div>
      )}

      {showImportModal && (
        <div className="modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) closeImportModal(); }}>
          <div className="modal import-modal">
            <div className="modal-header">
              <div>
                <h2>Import Candidates</h2>
                <p>Review your CSV before adding candidates to HumaveliOS.</p>
              </div>
              <button className="close-button" onClick={closeImportModal} aria-label="Close import">×</button>
            </div>

            {importMessage && <div className={importRows.length || importMessage.includes("imported") ? "import-message" : "form-error"}>{importMessage}</div>}

            {importErrors.length > 0 && (
              <div className="import-errors">
                <strong>Rows needing attention ({importErrors.length})</strong>
                <div>{importErrors.slice(0, 8).map((error) => <span key={error}>{error}</span>)}</div>
                {importErrors.length > 8 && <small>Showing the first 8 issues.</small>}
              </div>
            )}

            {importRows.length > 0 && (
              <div className="import-preview">
                <div className="import-preview-header">
                  <strong>Ready to import: {importRows.length}</strong>
                  <span>Maximum 500 rows per upload</span>
                </div>
                <div className="table-container">
                  <table>
                    <thead><tr><th>Candidate ID</th><th>Name</th><th>Role</th><th>Department</th><th>Source</th><th>Stage</th><th>Applied</th></tr></thead>
                    <tbody>
                      {importRows.slice(0, 8).map((candidate) => (
                        <tr key={candidate.candidate_id}>
                          <td>{candidate.candidate_id}</td>
                          <td>{candidate.full_name}</td>
                          <td>{candidate.role}</td>
                          <td>{candidate.department}</td>
                          <td>{candidate.source}</td>
                          <td>{candidate.stage}</td>
                          <td>{candidate.applied_date}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {importRows.length > 8 && <p className="analytics-note">Showing the first 8 valid rows. All valid rows will be imported.</p>}
              </div>
            )}

            <div className="modal-actions">
              <button type="button" className="cancel-button" onClick={closeImportModal} disabled={importSaving}>Cancel</button>
              <button type="button" className="save-button" onClick={importCandidateRows} disabled={importSaving || importRows.length === 0}>
                {importSaving ? "Importing..." : `Import ${importRows.length || ""} Candidate${importRows.length === 1 ? "" : "s"}`}
              </button>
            </div>
          </div>
        </div>
      )}


      {/* ======================================================
          CANDIDATE MODAL
          ====================================================== */}

      {showCandidateModal && (
        <div className="modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) closeCandidateModal(); }}>
          <div className="modal">
            <div className="modal-header"><div><h2>{editingCandidate ? "Edit Candidate" : "Add Candidate"}</h2><p>Candidate pipeline record</p></div><button className="close-button" onClick={closeCandidateModal} aria-label="Close candidate form">×</button></div>
            {candidateError && <div className="form-error">{candidateError}</div>}
            <form onSubmit={handleCandidateSubmit}>
              <div className="form-grid">
                <div className="form-field"><label>Candidate ID</label><input value={candidateForm.candidate_id} onChange={(e) => setCandidateField("candidate_id", e.target.value)} placeholder="CAN001" disabled={candidateSaving}/></div>
                <div className="form-field"><label>Full Name</label><input value={candidateForm.full_name} onChange={(e) => setCandidateField("full_name", e.target.value)} placeholder="Candidate name" disabled={candidateSaving}/></div>
                <div className="form-field"><label>Email</label><input type="email" value={candidateForm.email} onChange={(e) => setCandidateField("email", e.target.value)} placeholder="candidate@example.com" disabled={candidateSaving}/></div>
                <div className="form-field"><label>Role</label><input value={candidateForm.role} onChange={(e) => setCandidateField("role", e.target.value)} placeholder="HR Analyst" disabled={candidateSaving}/></div>
                <div className="form-field"><label>Department</label><input value={candidateForm.department} onChange={(e) => setCandidateField("department", e.target.value)} placeholder="Human Resources" disabled={candidateSaving}/></div>
                <div className="form-field"><label>Source</label><input value={candidateForm.source} onChange={(e) => setCandidateField("source", e.target.value)} placeholder="LinkedIn" disabled={candidateSaving}/></div>
                <div className="form-field"><label>Stage</label><select value={candidateForm.stage} onChange={(e) => setCandidateField("stage", e.target.value)} disabled={candidateSaving}>{CANDIDATE_STAGES.map((stage) => <option value={stage} key={stage}>{stage}</option>)}</select></div>
                <div className="form-field"><label>Applied Date</label><input type="date" value={candidateForm.applied_date} onChange={(e) => setCandidateField("applied_date", e.target.value)} disabled={candidateSaving}/></div>
                <div className="form-field"><label>Interview Date</label><input type="date" value={candidateForm.interview_date} onChange={(e) => setCandidateField("interview_date", e.target.value)} disabled={candidateSaving}/></div>
                <div className="form-field"><label>Offer Date</label><input type="date" value={candidateForm.offer_date} onChange={(e) => setCandidateField("offer_date", e.target.value)} disabled={candidateSaving}/></div>
                <div className="form-field"><label>Hired Date</label><input type="date" value={candidateForm.hired_date} onChange={(e) => setCandidateField("hired_date", e.target.value)} disabled={candidateSaving}/></div>
                <div className="form-field"><label>Recruiter</label><input value={candidateForm.recruiter} onChange={(e) => setCandidateField("recruiter", e.target.value)} placeholder="Recruiter name" disabled={candidateSaving}/></div>
              </div>
              <div className="form-field full-field"><label>Notes</label><textarea value={candidateForm.notes} onChange={(e) => setCandidateField("notes", e.target.value)} rows={3} placeholder="Interview notes or follow-up details" disabled={candidateSaving}/></div>
              <div className="modal-actions"><button type="button" className="cancel-button" onClick={closeCandidateModal} disabled={candidateSaving}>Cancel</button><button type="submit" className="save-button" disabled={candidateSaving}>{candidateSaving ? "Saving..." : editingCandidate ? "Save Changes" : "Create Candidate"}</button></div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================
          EMPLOYEE 360 PROFILE
          ====================================================== */}

      {viewingEmployee && (

        <div
          className="modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeEmployeeProfile();
            }
          }}
        >

          <div className="modal profile-modal">

            <div className="modal-header">

              <div>
                <h2>Employee 360</h2>
                <p>Employee-level HR and people analytics snapshot</p>
              </div>

              <button
                className="close-button"
                onClick={closeEmployeeProfile}
                aria-label="Close employee profile"
              >
                ×
              </button>

            </div>

            <div className="profile-body">

              <div className="profile-hero">
                <div className="profile-avatar">
                  {displayText(viewingEmployee.full_name, "?")
                    .charAt(0)
                    .toUpperCase()}
                </div>

                <div className="profile-hero-copy">
                  <h3>{displayText(viewingEmployee.full_name, "Unnamed employee")}</h3>
                  <p>
                    {displayText(viewingEmployee.designation, "Role not provided")} · {displayText(viewingEmployee.department, "Department not provided")}
                  </p>
                  <div className="profile-meta-row">
                    <span>{displayText(viewingEmployee.employee_id, "No ID")}</span>
                    <span className={viewingEmployee.is_active ? "status active" : "status inactive"}>
                      {viewingEmployee.is_active ? "Active" : "Inactive"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="profile-kpi-grid">

                <div className="profile-kpi">
                  <span>Tenure</span>
                  <strong>{calculateTenure(viewingEmployee)}</strong>
                  <small>Since {formatDate(viewingEmployee.date_of_joining)}</small>
                </div>

                <div className="profile-kpi">
                  <span>Performance</span>
                  <strong>{displayPerformance(viewingEmployee.performance_score)}</strong>
                  <small>Latest recorded score</small>
                </div>

                <div className="profile-kpi">
                  <span>Data completeness</span>
                  <strong>{getEmployeeCompleteness(viewingEmployee)}%</strong>
                  <small>Profile fields completed</small>
                </div>

              </div>

              <section className="profile-section lifecycle-profile-section">
                <div className="profile-section-header">
                  <div className="lifecycle-profile-header">
                    <div>
                      <h3>Employee lifecycle</h3>
                      <p>Recorded employment stage and exit information</p>
                    </div>
                    <button className="secondary-button" onClick={openLifecycleModal} disabled={lifecycleLoading}>
                      {lifecycleLoading ? "Loading..." : "Manage Lifecycle"}
                    </button>
                  </div>
                </div>

                {lifecycleError && <div className="form-error">{lifecycleError}</div>}

                {lifecycleLoading ? (
                  <div className="profile-empty">Loading lifecycle information...</div>
                ) : viewingLifecycle ? (
                  <div className="profile-detail-grid">
                    <div><span>Lifecycle status</span><strong>{viewingLifecycle.lifecycle_status}</strong></div>
                    <div><span>Lifecycle record</span><strong>{viewingLifecycle.has_lifecycle_record ? "Recorded" : "Not recorded"}</strong></div>
                    <div><span>Exit date</span><strong>{viewingLifecycle.exit_date ? formatDate(viewingLifecycle.exit_date) : "Not recorded"}</strong></div>
                    <div><span>Exit reason</span><strong>{displayText(viewingLifecycle.exit_reason)}</strong></div>
                    <div><span>Lifecycle updated</span><strong>{formatDate(viewingLifecycle.updated_at)}</strong></div>
                    <div><span>Exit notes</span><strong>{displayText(viewingLifecycle.exit_notes)}</strong></div>
                  </div>
                ) : (
                  <div className="profile-empty">Lifecycle information could not be loaded.</div>
                )}
              </section>

              <div className="profile-section-grid">

                <section className="profile-section">
                  <div className="profile-section-header">
                    <h3>Employment details</h3>
                    <p>Core workforce information</p>
                  </div>

                  <div className="profile-detail-grid">
                    <div><span>Department</span><strong>{displayText(viewingEmployee.department)}</strong></div>
                    <div><span>Designation</span><strong>{displayText(viewingEmployee.designation)}</strong></div>
                    <div><span>Employment type</span><strong>{displayText(viewingEmployee.employment_type)}</strong></div>
                    <div><span>Location</span><strong>{displayText(viewingEmployee.location)}</strong></div>
                    <div><span>Manager</span><strong>{displayText(viewingEmployee.manager)}</strong></div>
                    <div><span>Joined</span><strong>{formatDate(viewingEmployee.date_of_joining)}</strong></div>
                  </div>
                </section>

                <section className="profile-section">
                  <div className="profile-section-header">
                    <h3>Contact</h3>
                    <p>Employee communication details</p>
                  </div>

                  <div className="profile-detail-grid single-column">
                    <div><span>Email</span><strong>{displayText(viewingEmployee.email)}</strong></div>
                    <div><span>Status</span><strong>{displayText(viewingEmployee.status)}</strong></div>
                    <div><span>Last updated</span><strong>{formatDate(viewingEmployee.updated_at)}</strong></div>
                  </div>
                </section>

              </div>

              <section className="profile-section">
                <div className="profile-section-header">
                  <h3>Skills</h3>
                  <p>Skills recorded in the employee profile</p>
                </div>

                {getSkillList(viewingEmployee.skills).length ? (
                  <div className="skill-list">
                    {getSkillList(viewingEmployee.skills).map((skill) => (
                      <span className="skill-chip" key={skill}>{skill}</span>
                    ))}
                  </div>
                ) : (
                  <div className="profile-empty">No skills have been recorded for this employee.</div>
                )}
              </section>

              <div className="profile-note">
                <strong>HumaveliOS profile insight</strong>
                <span>This view summarizes the data currently stored for this employee. It does not infer information that is not recorded in HumaveliOS.</span>
              </div>

            </div>

          </div>

        </div>
      )}


      {/* ======================================================
          LIFECYCLE MODAL
          ====================================================== */}

      {showLifecycleModal && viewingEmployee && (
        <div className="modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) closeLifecycleModal(); }}>
          <div className="modal lifecycle-modal">
            <div className="modal-header">
              <div>
                <h2>Manage Employee Lifecycle</h2>
                <p>{displayText(viewingEmployee.full_name, "Employee")} · recorded lifecycle information</p>
              </div>
              <button className="close-button" onClick={closeLifecycleModal} aria-label="Close lifecycle form">×</button>
            </div>

            {lifecycleError && <div className="form-error">{lifecycleError}</div>}

            <form onSubmit={handleLifecycleSave}>
              <div className="form-grid">
                <div className="form-field">
                  <label>Lifecycle status</label>
                  <select value={lifecycleForm.lifecycle_status} onChange={(e) => setLifecycleForm((current) => ({ ...current, lifecycle_status: e.target.value }))} disabled={lifecycleSaving}>
                    {LIFECYCLE_STATUSES.map((status) => <option value={status} key={status}>{status}</option>)}
                  </select>
                </div>

                <div className="form-field">
                  <label>Exit date</label>
                  <input type="date" value={lifecycleForm.exit_date} onChange={(e) => setLifecycleForm((current) => ({ ...current, exit_date: e.target.value }))} disabled={lifecycleSaving || lifecycleForm.lifecycle_status !== "Exited"} />
                </div>

                <div className="form-field">
                  <label>Exit reason</label>
                  <select value={lifecycleForm.exit_reason} onChange={(e) => setLifecycleForm((current) => ({ ...current, exit_reason: e.target.value }))} disabled={lifecycleSaving || lifecycleForm.lifecycle_status !== "Exited"}>
                    <option value="">Not specified</option>
                    {EXIT_REASONS.map((reason) => <option value={reason} key={reason}>{reason}</option>)}
                  </select>
                </div>
              </div>

              <div className="form-field full-field">
                <label>Exit notes</label>
                <textarea rows={4} value={lifecycleForm.exit_notes} onChange={(e) => setLifecycleForm((current) => ({ ...current, exit_notes: e.target.value }))} placeholder="Optional context about the employee exit" disabled={lifecycleSaving || lifecycleForm.lifecycle_status !== "Exited"} />
              </div>

              <div className="lifecycle-form-note">
                <strong>Data rule</strong>
                <span>Choosing Exited requires an exit date. Saving Exited also marks the employee inactive. Other lifecycle stages keep the employee active.</span>
              </div>

              <div className="modal-actions">
                <button type="button" className="cancel-button" onClick={closeLifecycleModal} disabled={lifecycleSaving}>Cancel</button>
                <button type="submit" className="save-button" disabled={lifecycleSaving}>{lifecycleSaving ? "Saving..." : "Save Lifecycle"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* ======================================================
          CREATE GOAL MODAL
          ====================================================== */}

      {showGoalModal && (
        <div
          className="modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeGoalModal();
            }
          }}
        >
          <div className="modal">
            <div className="modal-header">
              <div>
                <h2>
                  {editingGoal
                    ? "Edit Performance Goal"
                    : "Create Performance Goal"}
                </h2>
                <p>
                  Assign and track a goal for an employee.
                </p>
              </div>

              <button
                type="button"
                className="close-button"
                onClick={closeGoalModal}
                disabled={goalSaving}
                aria-label="Close goal form"
              >
                ×
              </button>
            </div>

            {goalFormError && (
              <div className="form-error">
                {goalFormError}
              </div>
            )}

            <form
              onSubmit={
                editingGoal
                  ? handleGoalUpdate
                  : handleGoalSave
              }
            >
              <div className="form-grid">

                <div className="form-field">
                  <label>Employee *</label>

                  <select
                    value={goalForm.employee_id}
                    onChange={(event) =>
                      setGoalForm((current) => ({
                        ...current,
                        employee_id: event.target.value,
                      }))
                    }
                    disabled={goalSaving}
                  >
                    <option value="">
                      Select employee
                    </option>

                    {employees.map((employee) => (
                      <option
                        value={employee.id}
                        key={employee.id}
                      >
                        {employee.full_name} · {employee.employee_id}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label>Goal Title *</label>

                  <input
                    type="text"
                    value={goalForm.title}
                    onChange={(event) =>
                      setGoalForm((current) => ({
                        ...current,
                        title: event.target.value,
                      }))
                    }
                    placeholder="Improve recruitment turnaround time"
                    disabled={goalSaving}
                  />
                </div>

                <div className="form-field">
                  <label>Category</label>

                  <select
                    value={goalForm.category}
                    onChange={(event) =>
                      setGoalForm((current) => ({
                        ...current,
                        category: event.target.value,
                      }))
                    }
                    disabled={goalSaving}
                  >
                    <option value="General">General</option>
                    <option value="Business">Business</option>
                    <option value="Customer">Customer</option>
                    <option value="People">People</option>
                    <option value="Learning">Learning</option>
                  </select>
                </div>

                <div className="form-field">
                  <label>Performance Cycle</label>

                  <input
                    type="text"
                    value={goalForm.cycle}
                    onChange={(event) =>
                      setGoalForm((current) => ({
                        ...current,
                        cycle: event.target.value,
                      }))
                    }
                    placeholder="2026"
                    disabled={goalSaving}
                  />
                </div>

                <div className="form-field">
                  <label>Priority</label>

                  <select
                    value={goalForm.priority}
                    onChange={(event) =>
                      setGoalForm((current) => ({
                        ...current,
                        priority: event.target.value,
                      }))
                    }
                    disabled={goalSaving}
                  >
                    {GOAL_PRIORITIES.map((priority) => (
                      <option
                        value={priority}
                        key={priority}
                      >
                        {priority}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label>Status</label>

                  <select
                    value={goalForm.status}
                    onChange={(event) =>
                      setGoalForm((current) => ({
                        ...current,
                        status: event.target.value,
                      }))
                    }
                    disabled={goalSaving}
                  >
                    {GOAL_STATUSES.map((status) => (
                      <option
                        value={status}
                        key={status}
                      >
                        {status}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label>Due Date</label>

                  <input
                    type="date"
                    value={goalForm.due_date}
                    onChange={(event) =>
                      setGoalForm((current) => ({
                        ...current,
                        due_date: event.target.value,
                      }))
                    }
                    disabled={goalSaving}
                  />
                </div>

                <div className="form-field">
                  <label>Progress (%)</label>

                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    value={goalForm.progress}
                    onChange={(event) =>
                      setGoalForm((current) => ({
                        ...current,
                        progress: event.target.value,
                      }))
                    }
                    disabled={goalSaving}
                  />
                </div>

              </div>

              <div className="form-field full-field">
                <label>Description</label>

                <textarea
                  rows={4}
                  value={goalForm.description}
                  onChange={(event) =>
                    setGoalForm((current) => ({
                      ...current,
                      description: event.target.value,
                    }))
                  }
                  placeholder="Describe the expected outcome, success criteria or key deliverables."
                  disabled={goalSaving}
                />
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="cancel-button"
                  onClick={closeGoalModal}
                  disabled={goalSaving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="save-button"
                  disabled={goalSaving}
                >
                  {goalSaving
                    ? (editingGoal ? "Saving..." : "Creating...")
                    : (editingGoal ? "Save Changes" : "Create Goal")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================
          ADD / EDIT MODAL
          ====================================================== */}

      {showModal && (

        <div
          className="modal-overlay"
          onMouseDown={
            (event) => {

              if (
                event.target ===
                event.currentTarget
              ) {
                closeModal();
              }

            }
          }
        >

          <div className="modal">

            <div className="modal-header">

              <div>

                <h2>
                  {
                    editingEmployee
                      ? "Edit Employee"
                      : "Add Employee"
                  }
                </h2>

                <p>
                  {
                    editingEmployee
                      ? "Update the employee information."
                      : "Enter the employee information."
                  }
                </p>

              </div>


              <button
                className="close-button"
                onClick={
                  closeModal
                }
                disabled={
                  saving
                }
              >
                ×
              </button>

            </div>


            {formError && (

              <div className="form-error">
                {
                  formError
                }
              </div>

            )}


            <form
              onSubmit={
                handleSubmit
              }
            >

              <div className="form-grid">

                <div className="form-field">

                  <label>
                    Employee ID *
                  </label>

                  <input
                    type="text"
                    value={
                      form.employee_id
                    }
                    onChange={
                      (event) =>
                        setField(
                          "employee_id",
                          event.target.value
                        )
                    }
                    placeholder="EMP004"
                    disabled={
                      saving
                    }
                  />

                </div>


                <div className="form-field">

                  <label>
                    Full Name *
                  </label>

                  <input
                    type="text"
                    value={
                      form.full_name
                    }
                    onChange={
                      (event) =>
                        setField(
                          "full_name",
                          event.target.value
                        )
                    }
                    placeholder="Ananya Rao"
                    disabled={
                      saving
                    }
                  />

                </div>


                <div className="form-field">

                  <label>
                    Email *
                  </label>

                  <input
                    type="email"
                    value={
                      form.email
                    }
                    onChange={
                      (event) =>
                        setField(
                          "email",
                          event.target.value
                        )
                    }
                    placeholder="employee@example.com"
                    disabled={
                      saving
                    }
                  />

                </div>


                <div className="form-field">

                  <label>
                    Department *
                  </label>

                  <input
                    type="text"
                    value={
                      form.department
                    }
                    onChange={
                      (event) =>
                        setField(
                          "department",
                          event.target.value
                        )
                    }
                    placeholder="Human Resources"
                    disabled={
                      saving
                    }
                  />

                </div>


                <div className="form-field">

                  <label>
                    Designation *
                  </label>

                  <input
                    type="text"
                    value={
                      form.designation
                    }
                    onChange={
                      (event) =>
                        setField(
                          "designation",
                          event.target.value
                        )
                    }
                    placeholder="HR Executive"
                    disabled={
                      saving
                    }
                  />

                </div>


                <div className="form-field">

                  <label>
                    Employment Type
                  </label>

                  <select
                    value={
                      form.employment_type
                    }
                    onChange={
                      (event) =>
                        setField(
                          "employment_type",
                          event.target.value
                        )
                    }
                    disabled={
                      saving
                    }
                  >

                    <option value="Full-time">
                      Full-time
                    </option>

                    <option value="Part-time">
                      Part-time
                    </option>

                    <option value="Contract">
                      Contract
                    </option>

                    <option value="Intern">
                      Intern
                    </option>

                  </select>

                </div>


                <div className="form-field">

                  <label>
                    Date of Joining *
                  </label>

                  <input
                    type="date"
                    value={
                      form.date_of_joining
                    }
                    onChange={
                      (event) =>
                        setField(
                          "date_of_joining",
                          event.target.value
                        )
                    }
                    disabled={
                      saving
                    }
                  />

                </div>


                <div className="form-field">

                  <label>
                    Status
                  </label>

                  <select
                    value={
                      form.status
                    }
                    onChange={
                      (event) =>
                        setField(
                          "status",
                          event.target.value
                        )
                    }
                    disabled={
                      saving
                    }
                  >

                    <option value="Active">
                      Active
                    </option>

                    <option value="Inactive">
                      Inactive
                    </option>

                    <option value="On Leave">
                      On Leave
                    </option>

                  </select>

                </div>


                <div className="form-field">

                  <label>
                    Location
                  </label>

                  <input
                    type="text"
                    value={
                      form.location
                    }
                    onChange={
                      (event) =>
                        setField(
                          "location",
                          event.target.value
                        )
                    }
                    placeholder="Hyderabad"
                    disabled={
                      saving
                    }
                  />

                </div>


                <div className="form-field">

                  <label>
                    Manager
                  </label>

                  <input
                    type="text"
                    value={
                      form.manager
                    }
                    onChange={
                      (event) =>
                        setField(
                          "manager",
                          event.target.value
                        )
                    }
                    placeholder="HR Manager"
                    disabled={
                      saving
                    }
                  />

                </div>


                <div className="form-field">

                  <label>
                    Performance Score
                  </label>

                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={
                      form.performance_score
                    }
                    onChange={
                      (event) =>
                        setField(
                          "performance_score",
                          event.target.value
                        )
                    }
                    placeholder="90"
                    disabled={
                      saving
                    }
                  />

                </div>

              </div>


              <div className="form-field full-field">

                <label>
                  Skills
                </label>

                <textarea
                  value={
                    form.skills
                  }
                  onChange={
                    (event) =>
                      setField(
                        "skills",
                        event.target.value
                      )
                  }
                  placeholder="Recruitment, HR Operations, Excel, Power BI, SQL"
                  rows={3}
                  disabled={
                    saving
                  }
                />

              </div>


              <label className="checkbox-field">

                <input
                  type="checkbox"
                  checked={
                    form.is_active
                  }
                  onChange={
                    (event) =>
                      setField(
                        "is_active",
                        event.target.checked
                      )
                  }
                  disabled={
                    saving
                  }
                />

                <span>
                  Employee is currently active
                </span>

              </label>


              <div className="modal-actions">

                <button
                  type="button"
                  className="cancel-button"
                  onClick={
                    closeModal
                  }
                  disabled={
                    saving
                  }
                >
                  Cancel
                </button>


                <button
                  type="submit"
                  className="save-button"
                  disabled={
                    saving
                  }
                >
                  {
                    saving
                      ? "Saving..."
                      : editingEmployee
                      ? "Save Changes"
                      : "Create Employee"
                  }
                </button>

              </div>

            </form>

          </div>

        </div>

      )}

        </div>
      </div>

    </main>
  );
}
