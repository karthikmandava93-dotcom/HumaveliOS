export const MARKETING_COPY = {
  brand: {
    name: "HumaveliOS",
    domain: "https://www.humavelios.cv",
    contactEmailPlaceholder: "hello@humavelios.cv",
    sampleBadge: "Sample data",
  },
  hero: {
    options: [
      "Catch HR bottlenecks before they become missed goals.",
      "Turn scattered HR signals into owned team actions.",
      "One calm workspace for people, hiring, and goals.",
    ],
    activeHeadline: "Catch HR bottlenecks before they become missed goals.",
    subheadline:
      "HumaveliOS helps growing teams track employee records, hiring stages, onboarding plans, and goals in one place—flagging stalled items with clear owners and evidence.",
    primaryCta: "Book a demo",
    secondaryCta: "See how it works",
    reassurance: "Built for HR leads, founders, and operations teams on growing rosters.",
    screenshot: {
      src: "/images/marketing/hero-friction-radar-sample.webp",
      alt: "HumaveliOS Friction Radar and workspace overview displaying sample HR signals, owners, and goal progress",
      caption: "app.humavelios.cv — Friction Radar & Overview",
    },
  },
  problemStrip: {
    heading: "Fix the daily gaps that slow growing teams down.",
    items: [
      {
        title: "Spreadsheets drift",
        fix: "Keep employee directories, roles, and CSV roster imports in one structured workspace instead of conflicting sheets.",
      },
      {
        title: "Goals slip silently",
        fix: "Surface stale goals and stalled onboarding plans early with clear owners and supporting evidence.",
      },
      {
        title: "Hiring stalls without an owner",
        fix: "Track recruitment pipeline stages and stuck candidates in one place so handoffs stay visible.",
      },
    ],
  },
  productShowcase: {
    heading: "Focused workflows from first hire to daily operations.",
    features: [
      {
        id: "friction-radar",
        badge: "Core differentiator",
        heading: "Spot stalled goals, onboarding, and hiring before they compound.",
        bullets: [
          "Flags stale goals, stalled onboarding, and stuck candidates using rule-based signals.",
          "Pairs every alert with concrete evidence and a single named owner.",
          "Turns raw HR activity into a prioritized action list rather than passive charts.",
        ],
        imageSrc: "/images/marketing/feature-friction-radar-sample.webp",
        imageAlt: "HumaveliOS Friction Radar view showing sample alerts for stale goals, stalled onboarding, and stuck candidates",
        caption: "Friction Radar — Owned signals & evidence",
      },
      {
        id: "employees-360",
        badge: "Employees 360",
        heading: "Keep employee profiles and reporting lines accurate as headcount grows.",
        bullets: [
          "Centralizes employee directory details, profiles, and reporting structure in one view.",
          "Connects people records directly to onboarding plans, goals, and lifecycle stages.",
          "Supports role-based access so sensitive updates stay controlled.",
        ],
        imageSrc: "/images/marketing/feature-employees-360-sample.webp",
        imageAlt: "HumaveliOS Employees 360 directory and employee profile view with sample data",
        caption: "Employees 360 — Profiles & org view",
      },
      {
        id: "recruitment",
        badge: "Recruitment & ATS",
        heading: "Move candidates through clear stages without losing track of owners.",
        bullets: [
          "Organizes open roles and candidate stages in a clean pipeline view.",
          "Imports candidate or roster records via CSV to avoid manual re-entry.",
          "Highlights stuck candidates in Friction Radar before momentum fades.",
        ],
        imageSrc: "/images/marketing/feature-recruitment-sample.webp",
        imageAlt: "HumaveliOS Recruitment pipeline Kanban board showing sample candidate stages",
        caption: "Recruitment & ATS — Stage pipeline & CSV import",
      },
      {
        id: "ai-onboarding",
        badge: "AI Onboarding",
        heading: "Structure 30-60-90 day onboarding so new hires ramp with clarity.",
        bullets: [
          "Generates structured 30-60-90 day onboarding plans tailored to role context.",
          "Keeps milestones visible for new hires, managers, and HR.",
          "Flags stalled onboarding steps before a new starter falls behind.",
        ],
        imageSrc: "/images/marketing/feature-onboarding-sample.webp",
        imageAlt: "HumaveliOS AI Onboarding 30-60-90 day plan view with sample milestones",
        caption: "AI Onboarding — 30-60-90 day plans",
      },
    ],
  },
  howItWorks: {
    heading: "Get a structured people workspace running in three steps.",
    steps: [
      {
        step: "01",
        title: "Import your roster and roles",
        description:
          "Bring in employee profiles, CSV records, and workspace roles (Employee, Manager, HR, Admin) with clean structure.",
        snippetLabel: "Roster & Roles",
        snippetDetail: "CSV import + Employee, Manager, HR, Admin roles",
      },
      {
        step: "02",
        title: "Assign owners, goals and onboarding",
        description:
          "Set 30-60-90 day onboarding plans, performance goals, and hiring stages with clear accountability.",
        snippetLabel: "Plans & Ownership",
        snippetDetail: "30-60-90 plans, goals & pipeline owners",
      },
      {
        step: "03",
        title: "Act on live signals",
        description:
          "Review Friction Radar alerts backed by evidence and follow up on the exact item that needs attention.",
        snippetLabel: "Friction Radar",
        snippetDetail: "Evidence-backed alerts for stale goals & stuck candidates",
      },
    ],
  },
  rolesSection: {
    heading: "Each person sees exactly the data they need.",
    subtitle:
      "Role-based access across Employee, Manager, HR, and Admin keeps day-to-day workflows focused and bounded.",
    roles: [
      {
        id: "employee",
        label: "Employee",
        summary: "Focuses on personal goals, onboarding milestones, and core workspace updates.",
        capabilities: [
          "Views assigned goals and 30-60-90 day onboarding tasks.",
          "Updates personal progress without exposure to organization-wide HR administration.",
          "Works inside a clear, low-clutter daily workspace.",
        ],
        previewLabel: "Employee view — Personal goals & onboarding checklist",
      },
      {
        id: "manager",
        label: "Manager",
        summary: "Tracks team progress, onboarding ramp, and signals relevant to direct reports.",
        capabilities: [
          "Monitors team goals and new-hire 30-60-90 day onboarding progress.",
          "Reviews friction signals affecting team execution and follow-ups.",
          "Keeps day-to-day team check-ins grounded in current status.",
        ],
        previewLabel: "Manager view — Team goals, onboarding & friction items",
      },
      {
        id: "hr",
        label: "HR",
        summary: "Coordinates people operations, hiring pipelines, onboarding, and lifecycle workflows.",
        capabilities: [
          "Manages Employees 360 records, recruitment stages, and lifecycle/exit workflows.",
          "Triages Friction Radar alerts across hiring, onboarding, and goals.",
          "Supports consistent operational follow-through across teams.",
        ],
        previewLabel: "HR view — People ops, ATS pipeline & lifecycle workflows",
      },
      {
        id: "admin",
        label: "Admin",
        summary: "Oversees workspace configuration, user roles, and activity audit visibility.",
        capabilities: [
          "Assigns and manages Employee, Manager, HR, and Admin access roles.",
          "Reviews workspace activity logs for accountability.",
          "Maintains consistent workspace settings and data imports.",
        ],
        previewLabel: "Admin view — Users & Access, roles & activity log",
      },
    ],
  },
  security: {
    heading: "Practical controls built into everyday HR operations.",
    points: [
      "Role-based access across Employee, Manager, HR, and Admin roles so permissions stay scoped to responsibility.",
      "Encrypted transport (HTTPS/TLS) protecting traffic between browsers and application services.",
      "Activity log tracking workspace actions for clear operational accountability.",
    ],
    note: "Only capabilities currently present in the product are listed here; formal third-party compliance attestations or certifications are not claimed unless independently verified.",
  },
  proof: {
    heading: "Early access program for growing teams.",
    description:
      "We are onboarding a limited set of early access teams that want hands-on help setting up Friction Radar, roster workflows, and 30-60-90 day onboarding—and sharing direct feedback as the product evolves.",
    pilotPerks: [
      "Guided setup of your initial roster, roles, and sample/pilot workflows.",
      "Direct product walkthroughs focused on Friction Radar, Employees 360, Recruitment, and AI Onboarding.",
      "Priority input on upcoming workflow improvements for HR and operations teams.",
    ],
  },
  pricing: {
    heading: "Talk to us for pricing.",
    description:
      "Pricing is tailored to team size and rollout scope as we onboard early access and growing organizations. Share your team size below and we will walk through options directly.",
    cta: "Book a demo",
  },
  faq: {
    heading: "Common questions from HR and operations leads.",
    items: [
      {
        question: "Who is HumaveliOS built for?",
        answer:
          "HumaveliOS is built for HR leads, founders, and operations heads at growing teams who want employees, hiring, onboarding, and goals connected to an actionable signal list.",
      },
      {
        question: "How long does it take to start?",
        answer:
          "You can import an initial roster, configure roles, and start reviewing workflows quickly without a multi-quarter rollout. Exact onboarding time depends on your current spreadsheet cleanup and team size.",
      },
      {
        question: "How is workspace data protected?",
        answer:
          "HumaveliOS uses role-based access (Employee, Manager, HR, Admin), encrypted transport in transit, and an activity log to record workspace actions. See our Privacy and Terms pages for full details.",
      },
      {
        question: "Can we import data from spreadsheets?",
        answer:
          "Yes. HumaveliOS supports CSV import workflows so you can bring existing roster and recruitment data into structured views without re-typing records one by one.",
      },
      {
        question: "What do employees see in the workspace?",
        answer:
          "Employees see a role-scoped view focused on their own goals, onboarding tasks, and relevant updates rather than broad administrative or HR-only records.",
      },
      {
        question: "How does AI Onboarding work?",
        answer:
          "AI Onboarding helps structure 30-60-90 day onboarding plans for new hires while keeping milestones visible and surfacing stalled steps in Friction Radar.",
      },
    ],
  },
  demoForm: {
    heading: "Book a focused walkthrough of HumaveliOS.",
    subheading:
      "Tell us about your team and what you want to untangle first—whether that is Friction Radar alerts, hiring stages, 30-60-90 day onboarding, or employee records.",
    submitLabel: "Book a demo",
    consentText:
      "I agree to HumaveliOS processing my request to coordinate a demo and reviewing my information according to the Privacy Policy.",
  },
} as const;