import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import "./landing.css";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.humavelios.cv").replace(/\/+$/, "");
const DEMO_URL = process.env.NEXT_PUBLIC_DEMO_URL || "https://lagoutsite.pages.dev";

export const metadata: Metadata = {
  title: "HumaveliOS — People, Work & Operational Intelligence for Growing Teams",
  description:
    "HumaveliOS is an HR operations workspace for growing teams that unifies employee records, hiring pipelines, 30-60-90 day onboarding, and goal-drift alerts in one system.",
  alternates: {
    canonical: SITE_URL,
  },
  openGraph: {
    title: "HumaveliOS — People, Work & Operational Intelligence",
    description:
      "Replace disconnected spreadsheets and ATS trackers with one operational workspace for employee records, structured onboarding, and early attrition or goal-slippage signals.",
    url: SITE_URL,
    siteName: "HumaveliOS",
    type: "website",
    images: [
      {
        url: `${SITE_URL}/opengraph-image`,
        width: 1200,
        height: 630,
        alt: "HumaveliOS People & Operational Intelligence Workspace",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "HumaveliOS — People, Work & Operational Intelligence",
    description:
      "An HR operations workspace for growing teams: employee 360 records, ATS funnel tracking, 30-60-90 onboarding, and operational friction radar.",
    images: [`${SITE_URL}/opengraph-image`],
  },
};

const FEATURES = [
  {
    title: "Employee 360 & Lifecycle Records",
    description:
      "Maintain an audit-logged directory for every team member — role, department, tenure, skills, and exit tracking — with role-based permissions for Admins, HR, Managers, and Employees.",
  },
  {
    title: "People Friction Radar",
    description:
      "Detect stalled goals, overdue onboarding tasks, and aging candidates using rule-backed operational signals with clear evidence and owner assignment.",
  },
  {
    title: "30-60-90 Day Onboarding Plans",
    description:
      "Generate structured milestone checklists tailored to role, seniority, and focus areas so new hires ramp faster and managers track completion without status meetings.",
  },
  {
    title: "Recruitment & Funnel Tracking",
    description:
      "Import candidates via validated CSV, track stage progression from Applied to Hired, and review source and department breakdowns.",
  },
];

const STEPS = [
  {
    step: "01",
    title: "Set up your roster and open roles",
    description:
      "Add employee profiles and import candidate pipelines via CSV with row-level duplicate and field validation.",
  },
  {
    step: "02",
    title: "Assign owners, goals, and onboarding tracks",
    description:
      "Link user accounts to employee profiles, launch 30-60-90 day onboarding plans, and track measurable quarterly goals.",
  },
  {
    step: "03",
    title: "Act on live operational signals",
    description:
      "Review Friction Radar alerts and workforce analytics weekly to resolve bottlenecks before they turn into missed goals or turnover.",
  },
];

const USE_CASES = [
  {
    role: "People & HR Leads",
    outcome: "Reduce manual spreadsheet reconciliation across hiring, onboarding, performance cycles, and exit tracking.",
  },
  {
    role: "Department Managers",
    outcome: "Track team goals and onboarding milestones without chasing updates across chat threads.",
  },
  {
    role: "Founders & Operations",
    outcome: "Monitor headcount growth, hiring pipeline progress, and operational risk signals from one PostgreSQL-backed workspace.",
  },
];

const FAQS = [
  {
    q: "How does HumaveliOS handle role-based access to sensitive HR data?",
    a: "Every user account is assigned a server-enforced role — Admin, HR, Manager, or Employee. Employees can only access their own linked profile and goals, while authentication events, authorization denials, and workspace mutations are captured in a read-only Activity Log.",
  },
  {
    q: "Can we migrate existing candidate or employee spreadsheets?",
    a: "Yes. Recruitment & ATS supports bulk candidate CSV import with row-by-row duplicate and schema validation, and employee records can be created and updated through the REST API or workspace.",
  },
  {
    q: "What makes Friction Radar different from standard HR dashboards?",
    a: "Instead of static charts, Friction Radar evaluates operational rules — such as stale or overdue goals and overdue onboarding tasks — and surfaces the underlying record, rule ID, and recommended next action.",
  },
  {
    q: "How does workspace onboarding work?",
    a: "Administrators can create role-scoped accounts with strong password enforcement, link employee profiles, and configure team records directly from Users & Access.",
  },
];

export default function LandingPage() {
  const orgJsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "HumaveliOS",
    url: SITE_URL,
    logo: `${SITE_URL}/humavelios-logo.png`,
    description:
      "HumaveliOS is a people, work, and operational-intelligence workspace for growing teams.",
  };

  return (
    <div className="mkt-page">
      <a href="#main-content" className="mkt-skip">
        Skip to content
      </a>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }}
      />

      <header className="mkt-nav">
        <div className="mkt-wrap mkt-nav-inner">
          <Link href="/" className="mkt-brand" aria-label="HumaveliOS Home">
            <Image
              src="/humavelios-logo.png"
              alt="HumaveliOS"
              width={30}
              height={30}
              priority
              style={{ borderRadius: "7px", objectFit: "cover" }}
            />
            <span>HumaveliOS</span>
          </Link>

          <nav className="mkt-nav-links" aria-label="Primary">
            <a href="#features">Features</a>
            <a href="#how-it-works">How it works</a>
            <a href="#use-cases">Use cases</a>
            <a href="#security">Security</a>
            <a href="#faq">FAQ</a>
            <a href="#contact">Contact</a>
          </nav>

          <div className="mkt-nav-actions">
            <Link href="/login" className="mkt-btn mkt-btn-secondary">
              Log in
            </Link>
            <a href={DEMO_URL} className="mkt-btn mkt-btn-primary">
              Book a demo
            </a>
          </div>
        </div>
      </header>

      <main id="main-content">
        <section className="mkt-hero">
          <div className="mkt-wrap">
            <div className="mkt-eyebrow">People, Work &amp; Operational Intelligence</div>
            <h1 className="mkt-h1">
              Run employee records, hiring pipelines, and goal execution from one operational workspace.
            </h1>
            <p className="mkt-lead">
              HumaveliOS is an HR operations workspace for growing teams that connects your employee directory, 30-60-90 day onboarding, ATS pipeline, and rule-based friction alerts — without spreadsheet drift.
            </p>

            <div className="mkt-cta-row">
              <a href={DEMO_URL} className="mkt-btn mkt-btn-primary">
                Book a demo
              </a>
              <Link href="/login" className="mkt-btn mkt-btn-secondary">
                Log in to workspace
              </Link>
            </div>

            <div className="mkt-mockup" role="region" aria-label="HumaveliOS sample workspace preview">
              <div className="mkt-mockup-bar">
                <div className="mkt-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
                <span>www.humavelios.cv/app — Sample Preview (Illustrative Data)</span>
                <span>Sample Data · Role: Admin</span>
              </div>
              <div className="mkt-mockup-body">
                <aside className="mkt-mock-side" aria-label="Workspace modules preview">
                  <div className="mkt-mock-nav-item active">Overview</div>
                  <div className="mkt-mock-nav-item">Employees 360</div>
                  <div className="mkt-mock-nav-item">People Analytics</div>
                  <div className="mkt-mock-nav-item">Friction Radar</div>
                  <div className="mkt-mock-nav-item">AI Onboarding</div>
                  <div className="mkt-mock-nav-item">Recruitment &amp; ATS</div>
                  <div className="mkt-mock-nav-item">Performance &amp; Goals</div>
                  <div className="mkt-mock-nav-item">Activity Logs</div>
                </aside>
                <div className="mkt-mock-main">
                  <div className="mkt-mock-kpis">
                    <div className="mkt-mock-kpi">
                      <span>Active Workforce (Sample)</span>
                      <strong>142</strong>
                    </div>
                    <div className="mkt-mock-kpi">
                      <span>Retention Rate (Sample)</span>
                      <strong>96.4%</strong>
                    </div>
                    <div className="mkt-mock-kpi">
                      <span>30-60-90 Onboarding</span>
                      <strong>88%</strong>
                    </div>
                    <div className="mkt-mock-kpi">
                      <span>Open Friction Signals</span>
                      <strong>3</strong>
                    </div>
                  </div>
                  <div className="mkt-mock-table">
                    <div className="mkt-mock-row">
                      <div>
                        <strong>Friction Signal: Goal follow-up due</strong>
                        <div style={{ color: "#94a3b8", fontSize: "12px" }}>
                          Engineering · Platform Migration milestone at 35% (overdue 14d)
                        </div>
                      </div>
                      <span className="mkt-pill warn">Owner Assigned</span>
                    </div>
                    <div className="mkt-mock-row">
                      <div>
                        <strong>Onboarding Cohort: Senior Product Designer</strong>
                        <div style={{ color: "#94a3b8", fontSize: "12px" }}>
                          Day 30 milestone completed · 9 of 10 tasks verified
                        </div>
                      </div>
                      <span className="mkt-pill">On Track</span>
                    </div>
                    <div className="mkt-mock-row">
                      <div>
                        <strong>ATS Funnel: Screening to Interview</strong>
                        <div style={{ color: "#94a3b8", fontSize: "12px" }}>
                          24 active candidates · 62% stage conversion (sample figures)
                        </div>
                      </div>
                      <span className="mkt-pill">Healthy</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="mkt-section">
          <div className="mkt-wrap">
            <div className="mkt-section-head">
              <h2>Built for operational clarity, not vanity charts</h2>
              <p>
                Employee, hiring, onboarding, performance, and audit modules share a unified PostgreSQL-backed REST API.
              </p>
            </div>
            <div className="mkt-grid-2">
              {FEATURES.map((f) => (
                <article key={f.title} className="mkt-card">
                  <h3>{f.title}</h3>
                  <p>{f.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="how-it-works" className="mkt-section">
          <div className="mkt-wrap">
            <div className="mkt-section-head">
              <h2>How HumaveliOS works in three steps</h2>
              <p>Go from scattered spreadsheets to live operational tracking without a multi-month implementation.</p>
            </div>
            <div className="mkt-grid-3">
              {STEPS.map((s) => (
                <article key={s.step} className="mkt-card">
                  <div className="mkt-step-num">{s.step}</div>
                  <h3>{s.title}</h3>
                  <p>{s.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="use-cases" className="mkt-section">
          <div className="mkt-wrap">
            <div className="mkt-section-head">
              <h2>Designed for the people accountable for execution</h2>
              <p>Give each stakeholder the exact scope of workforce data they need.</p>
            </div>
            <div className="mkt-grid-3">
              {USE_CASES.map((u) => (
                <article key={u.role} className="mkt-card">
                  <h3>{u.role}</h3>
                  <p>{u.outcome}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="security" className="mkt-section">
          <div className="mkt-wrap">
            <div className="mkt-section-head">
              <h2>Security and data privacy for employee records</h2>
              <p>
                HR records contain sensitive personal and organizational data. HumaveliOS enforces server-side access boundaries and append-only auditability.
              </p>
            </div>
            <div className="mkt-grid-3">
              <article className="mkt-card">
                <h3>Role-Based Access Control</h3>
                <p>
                  Server-verified permissions for Admin, HR, Manager, and Employee accounts ensure staff only reach endpoints authorized for their role.
                </p>
              </article>
              <article className="mkt-card">
                <h3>Read-Only Audit Trail</h3>
                <p>
                  Authentication events, authorization denials, role updates, and workspace mutations are logged server-side with IP and actor attribution — never storing plaintext passwords.
                </p>
              </article>
              <article className="mkt-card">
                <h3>Hardened Sessions &amp; Persistence</h3>
                <p>
                  Browser sessions use HttpOnly, SameSite cookies backed by revocable server-side session records, salted PBKDF2-SHA256 password hashes, and PostgreSQL persistence.
                </p>
              </article>
            </div>
          </div>
        </section>

        <section id="faq" className="mkt-section">
          <div className="mkt-wrap">
            <div className="mkt-section-head">
              <h2>Frequently asked questions</h2>
              <p>Practical answers on setup, permissions, and data migration.</p>
            </div>
            <div className="mkt-faq-list">
              {FAQS.map((item) => (
                <details key={item.q} className="mkt-faq-item">
                  <summary>{item.q}</summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="mkt-section" style={{ borderBottom: 0 }}>
          <div className="mkt-wrap">
            <div className="mkt-cta-box">
              <div>
                <h2 style={{ margin: "0 0 8px", fontSize: "26px", letterSpacing: "-0.02em" }}>
                  See HumaveliOS with your team’s workflow
                </h2>
                <p style={{ margin: 0, color: "#94a3b8", maxWidth: "560px" }}>
                  Walk through Employee 360, Friction Radar, and 30-60-90 onboarding in a focused 20-minute session, or sign in to your workspace now.
                </p>
              </div>
              <div className="mkt-cta-row" style={{ marginBottom: 0 }}>
                <a href={DEMO_URL} className="mkt-btn mkt-btn-primary">
                  Book a demo
                </a>
                <Link href="/login" className="mkt-btn mkt-btn-secondary">
                  Log in
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section id="contact" className="mkt-section" style={{ borderBottom: 0, paddingTop: 0 }}>
          <div className="mkt-wrap">
            <div className="mkt-card" style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "16px" }}>
              <div>
                <h2 style={{ margin: "0 0 6px", fontSize: "20px", letterSpacing: "-0.015em" }}>Contact Us</h2>
                <p style={{ margin: 0, color: "#94a3b8", fontSize: "14px" }}>
                  Questions about HumaveliOS, onboarding, or team access? Reach us directly at{" "}
                  <a href="mailto:contact.lagout@gmail.com" style={{ color: "#6ee7b7", textDecoration: "none", fontWeight: 600 }}>
                    contact.lagout@gmail.com
                  </a>
                  .
                </p>
              </div>
              <a href="mailto:contact.lagout@gmail.com" className="mkt-btn mkt-btn-secondary">
                Email contact.lagout@gmail.com
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="mkt-footer">
        <div className="mkt-wrap mkt-footer-inner">
          <div>
            <strong>HumaveliOS</strong> · People, Work &amp; Operational Intelligence
          </div>
          <div className="mkt-footer-links">
            <Link href="/privacy">Privacy Policy</Link>
            <Link href="/terms">Terms of Service</Link>
            <a href="mailto:contact.lagout@gmail.com">Contact Us</a>
            <Link href="/login">Sign In</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
