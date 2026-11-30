import type {
  AuditLogEntry,
  Candidate,
  CandidateStage,
  Employee,
  EmployeeStatus,
  EmploymentType,
  PerformanceGoal,
  WorkspaceUser,
} from "@/types/domain";

const RAW_EMPLOYEES: Array<{
  id: string;
  code: string;
  name: string;
  dept: string;
  designation: string;
  type: EmploymentType;
  location: string;
  managerId: string | null;
  status: EmployeeStatus;
  joined: string;
  exitDate?: string | null;
  exitReason?: string | null;
  score: number | null;
  band: string;
  salary: number;
  skills: string[];
}> = [
  { id: "emp-01", code: "EMP-1001", name: "Ananya Kulkarni", dept: "Engineering", designation: "VP of Engineering", type: "Full-Time", location: "Bengaluru", managerId: null, status: "Active", joined: "2023-02-14", score: 94, band: "L8", salary: 6800000, skills: ["Architecture", "Distributed Systems", "Leadership"] },
  { id: "emp-02", code: "EMP-1002", name: "Rohan Deshmukh", dept: "Product", designation: "Head of Product", type: "Full-Time", location: "Bengaluru", managerId: null, status: "Active", joined: "2023-04-03", score: 91, band: "L8", salary: 6200000, skills: ["Product Strategy", "Roadmapping", "B2B SaaS"] },
  { id: "emp-03", code: "EMP-1003", name: "Neha Sharma", dept: "People & Ops", designation: "Head of People", type: "Full-Time", location: "Pune", managerId: null, status: "Active", joined: "2023-05-15", score: 92, band: "L7", salary: 4800000, skills: ["People Strategy", "Compensation", "Org Design"] },
  { id: "emp-04", code: "EMP-1004", name: "Vikramaditya Rao", dept: "Sales", designation: "VP of Sales", type: "Full-Time", location: "Hyderabad", managerId: null, status: "Active", joined: "2023-06-01", score: 89, band: "L8", salary: 6400000, skills: ["Enterprise Sales", "Pipeline Ops", "Negotiation"] },
  { id: "emp-05", code: "EMP-1005", name: "Meera Nair", dept: "Design", designation: "Lead Product Designer", type: "Full-Time", location: "Bengaluru", managerId: "emp-02", status: "Active", joined: "2023-08-21", score: 93, band: "L6", salary: 4200000, skills: ["Design Systems", "Figma", "UX Research"] },

  { id: "emp-06", code: "EMP-1006", name: "Aarav Patel", dept: "Engineering", designation: "Engineering Manager", type: "Full-Time", location: "Bengaluru", managerId: "emp-01", status: "Active", joined: "2023-09-11", score: 88, band: "L6", salary: 4600000, skills: ["Node.js", "PostgreSQL", "Team Leadership"] },
  { id: "emp-07", code: "EMP-1007", name: "Siddharth Verma", dept: "Engineering", designation: "Engineering Manager", type: "Full-Time", location: "Pune", managerId: "emp-01", status: "Active", joined: "2023-11-06", score: 86, band: "L6", salary: 4400000, skills: ["React", "TypeScript", "Platform Engineering"] },
  { id: "emp-08", code: "EMP-1008", name: "Divya Menon", dept: "Engineering", designation: "Staff Engineer", type: "Full-Time", location: "Bengaluru", managerId: "emp-06", status: "Active", joined: "2024-01-08", score: 95, band: "L6", salary: 4900000, skills: ["Go", "Kubernetes", "PostgreSQL"] },
  { id: "emp-09", code: "EMP-1009", name: "Karthik Iyer", dept: "Engineering", designation: "Senior Backend Engineer", type: "Full-Time", location: "Hyderabad", managerId: "emp-06", status: "Active", joined: "2024-02-19", score: 84, band: "L5", salary: 3400000, skills: ["Python", "FastAPI", "SQL"] },
  { id: "emp-10", code: "EMP-1010", name: "Priya Joshi", dept: "Engineering", designation: "Frontend Engineer", type: "Full-Time", location: "Pune", managerId: "emp-07", status: "Active", joined: "2024-03-18", score: 87, band: "L4", salary: 2600000, skills: ["Next.js", "TypeScript", "Accessibility"] },
  { id: "emp-11", code: "EMP-1011", name: "Arjun Reddy", dept: "Engineering", designation: "Senior Backend Engineer", type: "Full-Time", location: "Hyderabad", managerId: "emp-06", status: "Active", joined: "2024-04-22", score: 82, band: "L5", salary: 3300000, skills: ["Python", "Redis", "AWS"] },
  { id: "emp-12", code: "EMP-1012", name: "Sneha Chatterjee", dept: "Engineering", designation: "QA Engineer", type: "Full-Time", location: "Pune", managerId: "emp-07", status: "Active", joined: "2024-05-13", score: 85, band: "L4", salary: 2200000, skills: ["Playwright", "CI/CD", "API Testing"] },
  { id: "emp-13", code: "EMP-1013", name: "Kabir Malhotra", dept: "Engineering", designation: "Frontend Engineer", type: "Full-Time", location: "Bengaluru", managerId: "emp-07", status: "On Leave", joined: "2024-06-10", score: 79, band: "L4", salary: 2500000, skills: ["React", "Tailwind CSS", "GraphQL"] },
  { id: "emp-14", code: "EMP-1014", name: "Ishita Banerjee", dept: "Engineering", designation: "Senior Backend Engineer", type: "Contract", location: "Bengaluru", managerId: "emp-06", status: "Active", joined: "2025-01-20", score: 81, band: "C5", salary: 3100000, skills: ["Python", "Data Pipelines", "Postgres"] },
  { id: "emp-15", code: "EMP-1015", name: "Sagar Patil", dept: "Engineering", designation: "Engineering Intern", type: "Intern", location: "Pune", managerId: "emp-07", status: "Active", joined: "2026-01-05", score: null, band: "I1", salary: 600000, skills: ["TypeScript", "React", "CSS"] },

  { id: "emp-16", code: "EMP-1016", name: "Tanvi Gokhale", dept: "Product", designation: "Senior Product Manager", type: "Full-Time", location: "Bengaluru", managerId: "emp-02", status: "Active", joined: "2024-02-05", score: 90, band: "L5", salary: 3800000, skills: ["Analytics", "Discovery", "SQL"] },
  { id: "emp-17", code: "EMP-1017", name: "Nikhil Kapoor", dept: "Product", designation: "Product Manager", type: "Full-Time", location: "Pune", managerId: "emp-02", status: "Active", joined: "2024-07-15", score: 83, band: "L4", salary: 2900000, skills: ["PRDs", "User Interviews", "Prioritization"] },
  { id: "emp-18", code: "EMP-1018", name: "Ritika Sen", dept: "Product", designation: "Product Manager", type: "Full-Time", location: "Hyderabad", managerId: "emp-02", status: "Onboarding", joined: "2026-11-02", score: null, band: "L4", salary: 2800000, skills: ["PLG", "Funnels", "Experimentation"] },

  { id: "emp-19", code: "EMP-1019", name: "Devansh Bhatia", dept: "Design", designation: "Product Designer", type: "Full-Time", location: "Bengaluru", managerId: "emp-05", status: "Active", joined: "2024-08-12", score: 88, band: "L4", salary: 2700000, skills: ["Figma", "Prototyping", "Interaction Design"] },
  { id: "emp-20", code: "EMP-1020", name: "Aisha Siddiqui", dept: "Design", designation: "Product Designer", type: "Part-Time", location: "Pune", managerId: "emp-05", status: "Active", joined: "2025-03-03", score: 84, band: "L4", salary: 1800000, skills: ["Visual Design", "Accessibility", "Motion"] },
  { id: "emp-21", code: "EMP-1021", name: "Kunal Sawant", dept: "Design", designation: "Product Designer", type: "Full-Time", location: "Hyderabad", managerId: "emp-05", status: "Onboarding", joined: "2026-11-16", score: null, band: "L4", salary: 2600000, skills: ["Design Systems", "Wireframing"] },

  { id: "emp-22", code: "EMP-1022", name: "Pooja Hegde", dept: "People & Ops", designation: "People Operations Partner", type: "Full-Time", location: "Bengaluru", managerId: "emp-03", status: "Active", joined: "2024-03-04", score: 89, band: "L4", salary: 2400000, skills: ["HRIS", "Compliance", "Onboarding"] },
  { id: "emp-23", code: "EMP-1023", name: "Manish Tiwari", dept: "People & Ops", designation: "Talent Acquisition Lead", type: "Full-Time", location: "Hyderabad", managerId: "emp-03", status: "Active", joined: "2024-09-09", score: 86, band: "L5", salary: 2900000, skills: ["Tech Recruiting", "ATS", "Sourcing"] },
  { id: "emp-24", code: "EMP-1024", name: "Shruti Nambiar", dept: "People & Ops", designation: "People Operations Partner", type: "Full-Time", location: "Pune", managerId: "emp-03", status: "Active", joined: "2025-06-02", score: 80, band: "L4", salary: 2200000, skills: ["Payroll Ops", "Employee Relations"] },

  { id: "emp-25", code: "EMP-1025", name: "Aditya Saxena", dept: "Sales", designation: "Account Executive", type: "Full-Time", location: "Bengaluru", managerId: "emp-04", status: "Active", joined: "2024-05-06", score: 91, band: "L5", salary: 3200000, skills: ["Mid-Market", "Demos", "MEDDIC"] },
  { id: "emp-26", code: "EMP-1026", name: "Rhea D'Souza", dept: "Sales", designation: "Account Executive", type: "Full-Time", location: "Hyderabad", managerId: "emp-04", status: "Active", joined: "2024-10-14", score: 85, band: "L5", salary: 3100000, skills: ["Outbound", "SaaS Sales", "Renewals"] },
  { id: "emp-27", code: "EMP-1027", name: "Pranav Kulkarni", dept: "Sales", designation: "Customer Success Manager", type: "Full-Time", location: "Pune", managerId: "emp-04", status: "Offboarding", joined: "2024-04-01", score: 74, band: "L4", salary: 2400000, skills: ["QBRs", "Retention", "Onboarding"] },

  // Clean Exited records (single source of truth: Exited always has exitDate & exitReason)
  { id: "emp-28", code: "EMP-1028", name: "Varun Chopra", dept: "Engineering", designation: "Frontend Engineer", type: "Full-Time", location: "Bengaluru", managerId: "emp-07", status: "Exited", joined: "2023-10-02", exitDate: "2026-07-31", exitReason: "Career Growth", score: 78, band: "L4", salary: 2450000, skills: ["React", "JavaScript"] },
  { id: "emp-29", code: "EMP-1029", name: "Nandini Rao", dept: "Sales", designation: "Account Executive", type: "Full-Time", location: "Hyderabad", managerId: "emp-04", status: "Exited", joined: "2024-01-15", exitDate: "2026-09-15", exitReason: "Relocation", score: 82, band: "L5", salary: 3000000, skills: ["Enterprise Sales", "CRM"] },
  { id: "emp-30", code: "EMP-1030", name: "Harsh Vardhan", dept: "Product", designation: "Product Manager", type: "Full-Time", location: "Pune", managerId: "emp-02", status: "Exited", joined: "2023-12-04", exitDate: "2026-10-20", exitReason: "Higher Education", score: 85, band: "L4", salary: 2850000, skills: ["Roadmapping", "SQL"] },
];

const managerLookup = new Map(RAW_EMPLOYEES.map((e) => [e.id, e.name]));

export const SEED_EMPLOYEES: Employee[] = RAW_EMPLOYEES.map((item) => ({
  id: item.id,
  employeeCode: item.code,
  fullName: item.name,
  email: `${item.name.toLowerCase().replace(/[^a-z]+/g, ".")}@humavelios.cv`,
  department: item.dept,
  designation: item.designation,
  employmentType: item.type,
  location: item.location,
  managerId: item.managerId,
  managerName: item.managerId ? managerLookup.get(item.managerId) ?? null : null,
  status: item.status,
  dateOfJoining: item.joined,
  exitDate: item.exitDate ?? null,
  exitReason: item.exitReason ?? null,
  performanceScore: item.score,
  compensationBand: item.band,
  baseSalaryInr: item.salary,
  skills: item.skills,
  documents: [
    {
      id: `doc-${item.id}-1`,
      title: `Employment Agreement — ${item.code}.pdf`,
      category: "Contract",
      uploadedAt: item.joined,
      sizeLabel: "420 KB",
    },
    {
      id: `doc-${item.id}-2`,
      title: "Information Security & NDA Acknowledgement.pdf",
      category: "Policy",
      uploadedAt: item.joined,
      sizeLabel: "185 KB",
    },
  ],
  timeline: [
    {
      id: `tl-${item.id}-1`,
      date: item.joined,
      title: "Joined HumaveliOS",
      description: `Started as ${item.designation} in ${item.dept} (${item.location}).`,
      actor: "Neha Sharma",
    },
    ...(item.exitDate
      ? [
          {
            id: `tl-${item.id}-exit`,
            date: item.exitDate,
            title: "Status changed to Exited",
            description: `Recorded exit reason: ${item.exitReason ?? "Other"}.`,
            actor: "Neha Sharma",
          },
        ]
      : []),
  ],
}));

export const SEED_USERS: WorkspaceUser[] = [
  {
    id: "usr-01",
    email: "admin@humavelios.cv",
    name: "Workspace Admin",
    role: "admin",
    employeeId: "emp-01",
    active: true,
    createdAt: "2024-01-02T09:00:00Z",
    lastLoginAt: "2026-11-30T16:40:00Z",
  },
  {
    id: "usr-02",
    email: "neha.sharma@humavelios.cv",
    name: "Neha Sharma",
    role: "hr",
    employeeId: "emp-03",
    active: true,
    createdAt: "2024-01-10T10:15:00Z",
    lastLoginAt: "2026-11-30T14:22:00Z",
  },
  {
    id: "usr-03",
    email: "pooja.hegde@humavelios.cv",
    name: "Pooja Hegde",
    role: "hr",
    employeeId: "emp-22",
    active: true,
    createdAt: "2024-03-04T11:00:00Z",
    lastLoginAt: "2026-11-29T18:05:00Z",
  },
  {
    id: "usr-04",
    email: "aarav.patel@humavelios.cv",
    name: "Aarav Patel",
    role: "manager",
    employeeId: "emp-06",
    active: true,
    createdAt: "2024-02-01T08:30:00Z",
    lastLoginAt: "2026-11-30T11:10:00Z",
  },
  {
    id: "usr-05",
    email: "rohan.deshmukh@humavelios.cv",
    name: "Rohan Deshmukh",
    role: "manager",
    employeeId: "emp-02",
    active: true,
    createdAt: "2024-02-05T09:45:00Z",
    lastLoginAt: "2026-11-28T17:50:00Z",
  },
  {
    id: "usr-06",
    email: "sagar.patil@humavelios.cv",
    name: "Sagar Patil",
    role: "employee",
    employeeId: "emp-15",
    active: true,
    createdAt: "2026-01-05T09:00:00Z",
    lastLoginAt: "2026-11-29T10:12:00Z",
  },
  {
    id: "usr-07",
    email: "varun.chopra@humavelios.cv",
    name: "Varun Chopra",
    role: "employee",
    employeeId: "emp-28",
    active: false,
    createdAt: "2023-10-02T09:00:00Z",
    lastLoginAt: "2026-07-30T15:30:00Z",
  },
];

const CANDIDATE_STAGES: CandidateStage[] = [
  "Applied",
  "Applied",
  "Applied",
  "Screening",
  "Screening",
  "Interview",
  "Interview",
  "Offer",
  "Hired",
  "Rejected",
];

const CANDIDATE_SOURCES = [
  "LinkedIn",
  "Referral",
  "Careers Page",
  "Agency",
  "GitHub",
] as const;

const CANDIDATE_ROLES = [
  { role: "Senior Backend Engineer", dept: "Engineering" },
  { role: "Frontend Engineer", dept: "Engineering" },
  { role: "Product Designer", dept: "Design" },
  { role: "Product Manager", dept: "Product" },
  { role: "Account Executive", dept: "Sales" },
  { role: "People Operations Partner", dept: "People & Ops" },
];

const CANDIDATE_NAMES = [
  "Aditi Deshpande", "Raghavendra Singh", "Shreya Kulkarni", "Omkar Jadhav",
  "Kriti Aggarwal", "Vivek Subramanian", "Nisha Pillai", "Mayank Jain",
  "Swati Mishra", "Tushar Bansal", "Anjali Verma", "Deepak Nair",
  "Sonal Gupta", "Gaurav Shetty", "Pallavi Rao", "Karan Khanna",
  "Bhavna Choudhary", "Abhishek Tiwari", "Megha Sinha", "Yashwant Kumar",
  "Richa Saxena", "Saurabh Joshi", "Lavanya Krishnan", "Chirag Mehta",
  "Kavita Bhat", "Rishabh Arora", "Preeti Yadav", "Mohit Chauhan",
  "Divyani Sharma", "Tejaswini Gokhale", "Nitin Pandey", "Rashmi Kulkarni",
  "Arpit Srivastava", "Hema Sundaram", "Varsha Menon", "Siddhesh Pawar",
  "Aakanksha Roy", "Prateek Garg", "Madhuri Deshmukh", "Rajeshwar Nair",
];

export const SEED_CANDIDATES: Candidate[] = CANDIDATE_NAMES.map((name, idx) => {
  const roleInfo = CANDIDATE_ROLES[idx % CANDIDATE_ROLES.length];
  const stage = idx === 39 ? "Withdrawn" : CANDIDATE_STAGES[idx % CANDIDATE_STAGES.length];
  const month = String(((idx % 6) + 6)).padStart(2, "0");
  const day = String(((idx * 3) % 26) + 1).padStart(2, "0");
  return {
    id: `cand-${String(idx + 1).padStart(2, "0")}`,
    fullName: name,
    email: `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`,
    roleTitle: roleInfo.role,
    department: roleInfo.dept,
    location: ["Bengaluru", "Pune", "Hyderabad"][idx % 3],
    stage,
    source: CANDIDATE_SOURCES[idx % CANDIDATE_SOURCES.length],
    appliedAt: `2026-${month}-${day}`,
    updatedAt: `2026-11-${String((idx % 28) + 1).padStart(2, "0")}`,
    resumeUrl: `https://humavelios.cv/resumes/cand-${idx + 1}.pdf`,
    score: stage === "Applied" ? null : 68 + (idx % 28),
    notes: "Strong domain alignment; evaluated against role rubric.",
  };
});

export const SEED_GOALS: PerformanceGoal[] = [
  {
    id: "goal-01",
    employeeId: "emp-08",
    employeeName: "Divya Menon",
    department: "Engineering",
    title: "Reduce p95 API latency below 180ms",
    category: "Quality",
    cycle: "2026 Q4",
    priority: "High",
    progress: 78,
    status: "In Progress",
    dueDate: "2026-12-20",
    updatedAt: "2026-11-28",
  },
  {
    id: "goal-02",
    employeeId: "emp-15",
    employeeName: "Sagar Patil",
    department: "Engineering",
    title: "Ship accessible Design System primitives",
    category: "Delivery",
    cycle: "2026 Q4",
    priority: "High",
    progress: 35,
    status: "In Progress",
    dueDate: "2026-10-15",
    updatedAt: "2026-11-25",
  },
  {
    id: "goal-03",
    employeeId: "emp-16",
    employeeName: "Tanvi Gokhale",
    department: "Product",
    title: "Launch self-serve CSV importer for ATS",
    category: "Customer",
    cycle: "2026 Q4",
    priority: "High",
    progress: 100,
    status: "Completed",
    dueDate: "2026-11-15",
    updatedAt: "2026-11-12",
  },
  {
    id: "goal-04",
    employeeId: "emp-25",
    employeeName: "Aditya Saxena",
    department: "Sales",
    title: "Close 12 mid-market annual contracts",
    category: "Growth",
    cycle: "2026 Q4",
    priority: "High",
    progress: 83,
    status: "In Progress",
    dueDate: "2026-12-31",
    updatedAt: "2026-11-29",
  },
  {
    id: "goal-05",
    employeeId: "emp-22",
    employeeName: "Pooja Hegde",
    department: "People & Ops",
    title: "Achieve 95% 30-day onboarding completion",
    category: "Operations",
    cycle: "2026 Q4",
    priority: "Medium",
    progress: 90,
    status: "In Progress",
    dueDate: "2026-12-18",
    updatedAt: "2026-11-27",
  },
];

export const SEED_AUDIT_LOGS: AuditLogEntry[] = [
  {
    id: "aud-01",
    timestamp: "2026-11-30T16:40:00Z",
    actorEmail: "admin@humavelios.cv",
    action: "USER_LOGIN",
    module: "Users & Access",
    target: "admin@humavelios.cv",
    summary: "Authenticated via workspace credentials.",
    ipAddress: "103.21.58.14",
  },
  {
    id: "aud-02",
    timestamp: "2026-11-29T14:15:00Z",
    actorEmail: "neha.sharma@humavelios.cv",
    action: "EMPLOYEE_CREATED",
    module: "Employees",
    target: "EMP-1021 (Kunal Sawant)",
    summary: "Created employee profile in Design (Hyderabad).",
    ipAddress: "103.21.58.22",
  },
  {
    id: "aud-03",
    timestamp: "2026-11-28T11:30:00Z",
    actorEmail: "neha.sharma@humavelios.cv",
    action: "ROLE_UPDATED",
    module: "Users & Access",
    target: "aarav.patel@humavelios.cv",
    summary: "Assigned Manager role and linked profile EMP-1006.",
    before: { role: "employee" },
    after: { role: "manager" },
    ipAddress: "103.21.58.22",
  },
];
