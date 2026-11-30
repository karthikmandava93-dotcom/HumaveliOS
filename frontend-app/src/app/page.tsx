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
      "Maintain a single audit-logged record for every hire—role, department, compensation band, tenure, skills, and exit reasons—with role-based visibility for Admins, HR, Managers, and Employees.",
  },
  {
    title: "People Friction Radar",
    description:
      "Detect stalled goals, overdue onboarding tasks, and unreviewed inactive records automatically using rule-backed signals with clear evidence and owner assignment.",
  },
  {
    title: "30-60-90 Day Onboarding Plans",
    description:
      "Generate structured milestone checklists tailored to role, seniority, and focus areas so new hires ship faster and managers track completion without status meetings.",
  },
  {
    title: "Recruitment & Funnel Analytics",
    description:
      "Import candidates via CSV, track stage conversion from Applied to Hired, and pinpoint where applicants drop out across sources and departments.",
  },
];

const STEPS = [
  {
    step: "01",
    title: "Import your roster and open roles",
    description:
      "Upload existing employee records and candidate pipelines in minutes or add entries directly with built-in validation.",
  },
  {
    step: "02",
    title: "Assign owners, goals, and onboarding tracks",
    description:
      "Link user accounts to employee profiles, launch 30-60-90 day onboarding plans, and set measurable quarterly goals.",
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
    outcome: "Eliminate manual spreadsheet reconciliation across hiring, onboarding, performance cycles, and exit tracking.",
  },
  {
    role: "Department Managers",
    outcome: "See which direct reports have overdue milestones or stalled goals without chasing updates across chat threads.",
  },
  {
    role: "Founders & Operations",
    outcome: "Track headcount growth, active retention rate, and hiring funnel conversion from one verifiable source of truth.",
  },
];

const FAQS = [
  {
    q: "How does HumaveliOS handle role-based access to sensitive HR data?",
    a: "Every user account is assigned a strict role—Admin, HR, Manager, or Employee. Employees can only view their own linked profile, while administrative changes are recorded in a read-only Activity Log.",
  },
  {
    q: "Can we migrate existing candidate or employee spreadsheets?",
    a: "Yes. Recruitment & ATS includes a downloadable CSV template with row-by-row validation before import, and employee records can be added or updated directly through the REST API or workspace.",
  },
  {
    q: "What makes Friction Radar different from standard HR dashboards?",
    a: "Instead of static charts, Friction Radar evaluates live operational rules—such as goals overdue past 30 days or stalled onboarding tasks—and surfaces the underlying record, rule ID, and recommended next action.",
  },
  {
    q: "How fast can a team get started?",
    a: "You can provision your workspace, create role-scoped accounts, and import your active roster in under 15 minutes.",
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
        {/* HERO */}
        <section className="mkt-hero">
          <div className="mkt-wrap">
            <div className="mkt-eyebrow">People, Work &amp; Operational Intelligence</div>
            <h1 className="mkt-h1">
              Run employee records, hiring pipelines, and goal execution from one operational workspace.
            </h1>
            <p className="mkt-lead">
              HumaveliOS is an HR operations workspace for growing teams that connects your employee directory, 30-60-90 day onboarding, ATS funnel, and rule-based friction alerts—without spreadsheet drift.
            </p>

            <div className="mkt-cta-row">
              <a href={DEMO_URL} className="mkt-btn mkt-btn-primary">
                Book a demo
              </a>
              <Link href="/login" className="mkt-btn mkt-btn-secondary">
                Log in to workspace
              </Link>
            </div>

            {/* Real UI Product Mockup */}
            <div className="mkt-mockup" role="region" aria-label="HumaveliOS workspace preview">
              <div className="mkt-mockup-bar">
                <div className="mkt-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
                <span>app.humavelios.cv — Executive Overview &amp; Friction Radar</span>
                <span>Role: Admin</span>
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
                      <span>Active Workforce</span>
                      <strong>142</strong>
                    </div>
                    <div className="mkt-mock-kpi">
                      <span>Retention Rate</span>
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
                          24 active candidates · 62% stage conversion this month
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

        {/* FEATURES */}
        <section id="features" className="mkt-section">
          <div className="mkt-wrap">
            <div className="mkt-section-head">
              <h2>Built for operational clarity, not vanity charts</h2>
              <p>
                Every module reads from the same employee and hiring data model so numbers match across leadership reviews and daily check-ins.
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

        {/* HOW IT WORKS */}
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

        {/* USE CASES */}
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

        {/* SECURITY & DATA PRIVACY */}
        <section id="security" className="mkt-section">
          <div className="mkt-wrap">
            <div className="mkt-section-head">
              <h2>Security and data privacy for employee records</h2>
              <p>
                HR records contain sensitive personal and organizational data. HumaveliOS enforces strict access boundaries and auditability by default.
              </p>
            </div>
            <div className="mkt-grid-3">
              <article className="mkt-card">
                <h3>Role-Based Access Control</h3>
                <p>
                  Separate permissions for Admin, HR, Manager, and Employee accounts ensure staff only see records authorized for their role.
                </p>
              </article>
              <article className="mkt-card">
                <h3>Read-Only Audit Trail</h3>
                <p>
                  Authentication events, role updates, and workspace changes are logged with timestamps and actor attribution—never storing plaintext passwords.
                </p>
              </article>
              <article className="mkt-card">
                <h3>Encrypted Transport &amp; Isolation</h3>
                <p>
                  All API traffic is served over TLS with bearer-token session validation, hashed credentials, and PostgreSQL persistence.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* FAQ */}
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

        {/* FINAL CTA */}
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

        {/* CONTACT US */}
        <section id="contact" className="mkt-section" style={{ borderBottom: 0, paddingTop: 0 }}>
          <div className="mkt-wrap">
            <div className="mkt-card" style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "16px" }}>
              <div>
                <h2 style={{ margin: "0 0 6px", fontSize: "20px", letterSpacing: "-0.015em" }}>Contact Us</h2>
                <p style={{ margin: 0, color: "#94a3b8", fontSize: "14px" }}>
                  Questions about HumaveliOS, onboarding, or team access? Reach us directly at 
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
