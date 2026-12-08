import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  CheckCircle2,
  CheckSquare,
  FileCheck2,
  GitBranch,
  Lock,
  Radar,
  ShieldCheck,
  Sparkles,
  Target,
  UserCheck,
  Users,
} from 'lucide-react';
import { OrbitalHeroVisual } from '../../components/brand/OrbitalHeroVisual';
import { SectionAura } from '../../components/brand/SectionAura';
import { FrictionRadarPreview } from '../../components/marketing/FrictionRadarPreview';
import { ProductExperiencePreview } from '../../components/marketing/ProductExperiencePreview';
import { Reveal } from '../../lib/reveal';
import { usePageMeta } from '../../lib/seo';

const ROLE_PORTALS = [
  {
    id: 'employee',
    title: 'Employee Portal',
    tagline: 'Personal clarity without exposing peer data.',
    summary:
      'Employees access only their own profile, onboarding roadmap, personal goals, documents and activity updates.',
    capabilities: [
      'View personal profile & request updates',
      'Track assigned 30-60-90 onboarding checklist',
      'Update progress and status on personal goals',
      'Review documents and personal notifications',
    ],
    accessRule: 'Server restricts employee queries to the authenticated user’s linked employee record.',
  },
  {
    id: 'manager',
    title: 'Manager Workspace',
    tagline: 'Visibility into direct reports and team momentum.',
    summary:
      'Managers stay aligned with direct reports across goals, onboarding milestones and team-level friction signals.',
    capabilities: [
      'Direct reports roster & team status overview',
      'Create, review and track team performance goals',
      'Monitor new-hire onboarding progress',
      'Review team friction signals before deadlines slip',
    ],
    accessRule: 'Server verifies manager role permissions on analytics, goals and team onboarding endpoints.',
  },
  {
    id: 'hr',
    title: 'HR Portal',
    tagline: 'Complete operational command across the employee lifecycle.',
    summary:
      'HR teams run directory management, hiring pipelines, 30-60-90 onboarding, exits, analytics and Friction Radar.',
    capabilities: [
      'Employees 360 directory & lifecycle transitions',
      'Recruitment ATS pipeline & validated CSV imports',
      'AI-assisted 30-60-90 onboarding plan generation & approval',
      'Full Friction Radar triage, ownership & workforce analytics',
    ],
    accessRule: 'HR role receives full operational people access while security/admin system controls stay isolated.',
  },
  {
    id: 'admin',
    title: 'Admin Portal',
    tagline: 'Account governance, role boundaries and audit accountability.',
    summary:
      'Administrators manage user accounts, role assignments, employee profile links, workspace settings and server audit logs.',
    capabilities: [
      'Create, activate/deactivate and manage user accounts',
      'Assign roles across Admin, HR, Manager and Employee',
      'Link user accounts to employee directory profiles',
      'Inspect filterable server-side security & activity audit logs',
    ],
    accessRule: 'Admin routes (/users, /audit-logs) enforce administrator verification on every server request.',
  },
];

const SECURITY_ITEMS = [
  {
    title: 'Role-Based Access Control',
    desc: 'Every endpoint verifies user role permissions server-side across Admin, HR, Manager and Employee boundaries.',
    icon: UserCheck,
  },
  {
    title: 'Secure Session Controls',
    desc: 'Salted PBKDF2-HMAC-SHA256 password hashing and HMAC-signed session tokens with explicit expiration and logout.',
    icon: Lock,
  },
  {
    title: 'Server Audit Logging',
    desc: 'Authentication events, user changes, lifecycle updates, goals and onboarding actions are recorded to audit logs.',
    icon: FileCheck2,
  },
  {
    title: 'Employee Data Isolation',
    desc: 'Employees can only read their own linked profile, goals and onboarding tasks — enforced on the API.',
    icon: ShieldCheck,
  },
  {
    title: 'Controlled Sensitive Access',
    desc: 'Administrative account management and people operations workflows are cleanly separated by role scope.',
    icon: Users,
  },
  {
    title: 'Organization-Scoped Design',
    desc: 'Built for structured HR records, clean data quality checks and secure document & CSV handling.',
    icon: GitBranch,
  },
];

export function HomePage() {
  const [selectedRole, setSelectedRole] = useState('hr');

  usePageMeta({
    title: 'HumaveliOS — People operations. Without the friction.',
    description:
      'One intelligent workspace for managing employees, recruitment, onboarding and workforce performance — with the clarity to know what needs attention next.',
    path: '/',
  });

  const activePortal = ROLE_PORTALS.find((r) => r.id === selectedRole) || ROLE_PORTALS[0];

  return (
    <>
      {/* SECTION 02 — HERO */}
      <section className="hero-section">
        <div className="container">
          <div className="hero-grid">
            <div className="hero-copy">
              <div className="eyebrow">
                <span className="eyebrow-dot" aria-hidden="true" />
                <span>HR Operations &amp; Workforce Intelligence</span>
              </div>

              <h1 className="hero-headline">
                People operations.
                <br />
                <span className="hero-headline-accent">Without the friction.</span>
              </h1>

              <p className="hero-description">
                One intelligent workspace for managing employees, recruitment, onboarding and workforce
                performance — with the clarity to know what needs attention next.
              </p>

              <div className="hero-ctas">
                <Link to="/demo" className="btn btn-primary btn-lg">
                  <span>Request a Demo</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
                <Link to="/platform" className="btn btn-secondary btn-lg">
                  <span>Explore HumaveliOS</span>
                </Link>
              </div>

              <div className="hero-positioning">
                <strong>Built for growing teams (20–500 people)</strong>
                <span aria-hidden="true">·</span>
                <span>One workspace. Connected people operations. Clear next actions.</span>
              </div>
            </div>

            <div>
              <OrbitalHeroVisual />
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 03 — TRUST / VALUE PROPOSITION */}
      <section className="section-band section-band--surface">
        <div className="container">
          <Reveal className="section-header">
            <div className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              <span>Why HumaveliOS</span>
            </div>
            <h2 className="section-title">
              Your people operations deserve more than disconnected tools.
            </h2>
            <p className="section-subtitle">
              From employee lifecycle and onboarding to recruitment and workforce intelligence, HumaveliOS
              brings your people operations into one intelligent workspace.
            </p>
          </Reveal>

          <div className="principles-grid">
            <Reveal className="principle-item" delay={40}>
              <span className="principle-num">01 — Connected Operations</span>
              <h3 className="principle-title">Unified employee &amp; HR workflows</h3>
              <p className="principle-desc">
                Bring employee records, candidate pipelines, 30-60-90 onboarding plans, goals and lifecycle
                transitions together in one consistent data core.
              </p>
            </Reveal>

            <Reveal className="principle-item" delay={120}>
              <span className="principle-num">02 — Operational Clarity</span>
              <h3 className="principle-title">Know what is actually happening</h3>
              <p className="principle-desc">
                See real onboarding progress, hiring stage movement, tenure patterns and incomplete records
                without reconciling scattered spreadsheets.
              </p>
            </Reveal>

            <Reveal className="principle-item" delay={200}>
              <span className="principle-num">03 — Actionable Intelligence</span>
              <h3 className="principle-title">Evidence, ownership and next moves</h3>
              <p className="principle-desc">
                Most platforms stop at charts. HumaveliOS surfaces what needs attention, shows the underlying
                evidence, assigns an owner and tracks follow-through.
              </p>
            </Reveal>
          </div>
        </div>
      </section>

      {/* SECTION 04 — FRICTION RADAR (SIGNATURE FEATURE) */}
      <section className="section-band" id="friction-radar">
        <div className="container">
          <Reveal className="section-header">
            <div className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              <span>Signature Feature · Friction Radar</span>
            </div>
            <h2 className="section-title">See the friction. Know the next move.</h2>
            <p className="section-subtitle">
              Friction Radar helps HR teams identify operational issues, understand the evidence and take
              action before small delays become bigger problems. Click any finding below to inspect its
              evidence and recommended action.
            </p>
          </Reveal>

          <Reveal delay={80}>
            <FrictionRadarPreview />
          </Reveal>

          <div style={{ marginTop: '1.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
              Detects stalled onboarding tasks, aging candidates, overdue or stale goals, missing managers and incomplete profiles.
            </p>
            <Link to="/friction-radar" className="btn btn-secondary btn-sm">
              <span>Deep dive into Friction Radar</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* SECTION 05 — PLATFORM OVERVIEW (MODULAR EDITORIAL LAYOUT) */}
      <section className="section-band section-band--surface" id="platform">
        <div className="container">
          <Reveal className="section-header">
            <div className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              <span>Platform Modules</span>
            </div>
            <h2 className="section-title">Everything your people operations need. In one workspace.</h2>
          </Reveal>

          <div className="modules-editorial">
            <Reveal className="module-panel module-panel--wide" delay={30}>
              <div>
                <div className="module-icon-badge" aria-hidden="true">
                  <Users size={21} />
                </div>
                <h3 style={{ fontSize: '1.45rem', marginTop: '1rem' }}>Employees 360</h3>
                <p style={{ color: 'var(--text-secondary)', marginTop: '0.55rem', maxWidth: '34rem', lineHeight: 1.6 }}>
                  A complete employee directory, structured employee profiles, reporting lines, organizational
                  metadata, lifecycle tracking and clean record management.
                </p>
              </div>
              <div className="module-meta-list">
                <span className="module-tag">Search &amp; filters</span>
                <span className="module-tag">Department &amp; location metadata</span>
                <span className="module-tag">Manager mapping</span>
                <span className="module-tag">Profile completeness</span>
              </div>
            </Reveal>

            <Reveal className="module-panel module-panel--tall" delay={90}>
              <div>
                <div className="module-icon-badge" aria-hidden="true">
                  <CheckSquare size={21} />
                </div>
                <h3 style={{ fontSize: '1.35rem', marginTop: '1rem' }}>30-60-90 Onboarding</h3>
                <p style={{ color: 'var(--text-secondary)', marginTop: '0.55rem', lineHeight: 1.6 }}>
                  Structured Day-30, Day-60 and Day-90 onboarding roadmaps with task ownership, target dates
                  and real-time completion progress.
                </p>
              </div>
              <div className="module-meta-list">
                <span className="module-tag">Phase milestones</span>
                <span className="module-tag">Mentor assignment</span>
                <span className="module-tag">Employee self check-off</span>
              </div>
            </Reveal>

            <Reveal className="module-panel module-panel--half" delay={60}>
              <div>
                <div className="module-icon-badge" aria-hidden="true">
                  <Briefcase size={21} />
                </div>
                <h3 style={{ fontSize: '1.3rem', marginTop: '1rem' }}>Recruitment &amp; ATS</h3>
                <p style={{ color: 'var(--text-secondary)', marginTop: '0.5rem', lineHeight: 1.6 }}>
                  Track candidates across Applied, Screening, Interview, Offer and Hired stages with validated
                  bulk CSV import and hiring funnel intelligence.
                </p>
              </div>
              <div className="module-meta-list">
                <span className="module-tag">Stage tracking</span>
                <span className="module-tag">CSV import validation</span>
                <span className="module-tag">Source effectiveness</span>
              </div>
            </Reveal>

            <Reveal className="module-panel module-panel--half" delay={120}>
              <div>
                <div className="module-icon-badge" aria-hidden="true">
                  <Target size={21} />
                </div>
                <h3 style={{ fontSize: '1.3rem', marginTop: '1rem' }}>Performance &amp; Goals</h3>
                <p style={{ color: 'var(--text-secondary)', marginTop: '0.5rem', lineHeight: 1.6 }}>
                  Assign cycle goals with clear ownership, priorities, due dates and transparent progress
                  updates — feeding directly into Friction Radar follow-ups.
                </p>
              </div>
              <div className="module-meta-list">
                <span className="module-tag">Cycle tracking</span>
                <span className="module-tag">Progress &amp; priority</span>
                <span className="module-tag">Employee check-ins</span>
              </div>
            </Reveal>

            <Reveal className="module-panel module-panel--wide" delay={60}>
              <div>
                <div className="module-icon-badge" aria-hidden="true">
                  <BarChart3 size={21} />
                </div>
                <h3 style={{ fontSize: '1.35rem', marginTop: '1rem' }}>People Analytics</h3>
                <p style={{ color: 'var(--text-secondary)', marginTop: '0.5rem', lineHeight: 1.6 }}>
                  Headcount, active workforce rate, recent joiners, tenure distribution, department breakdown,
                  hiring funnel conversion and data-quality diagnostics.
                </p>
              </div>
              <div className="module-meta-list">
                <span className="module-tag">Headcount &amp; tenure</span>
                <span className="module-tag">Hiring funnel</span>
                <span className="module-tag">Data quality checks</span>
              </div>
            </Reveal>

            <Reveal className="module-panel module-panel--tall" delay={120}>
              <div>
                <div className="module-icon-badge" aria-hidden="true">
                  <GitBranch size={21} />
                </div>
                <h3 style={{ fontSize: '1.35rem', marginTop: '1rem' }}>Lifecycle Management</h3>
                <p style={{ color: 'var(--text-secondary)', marginTop: '0.5rem', lineHeight: 1.6 }}>
                  Manage transitions from Onboarding and Active to On Leave, Offboarding and Exited with
                  structured exit dates, reasons and notes.
                </p>
              </div>
              <div className="module-meta-list">
                <span className="module-tag">Status transitions</span>
                <span className="module-tag">Exit reasons</span>
                <span className="module-tag">Audit trail</span>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* SECTION 06 — PRODUCT EXPERIENCE */}
      <section className="section-band">
        <div className="container">
          <Reveal className="section-header">
            <div className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              <span>Product Experience</span>
            </div>
            <h2 className="section-title">Designed for calm, high-trust HR execution.</h2>
            <p className="section-subtitle">
              Switch through the workspace modules below to see how HumaveliOS organizes daily HR operations,
              employee records and Friction Radar signals in one cohesive interface.
            </p>
          </Reveal>

          <Reveal delay={80}>
            <ProductExperiencePreview />
          </Reveal>
        </div>
      </section>

      {/* SECTION 07 — ROLE-BASED EXPERIENCE */}
      <section className="section-band section-band--lavender">
        <div className="container">
          <Reveal className="section-header">
            <div className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              <span>Role-Based Experience</span>
            </div>
            <h2 className="section-title">Four tailored portals. One server-enforced permission core.</h2>
            <p className="section-subtitle">
              Every user sees only what their role permits. Access boundaries are checked on the server for
              every request — never merely hidden in the interface.
            </p>
          </Reveal>

          <div className="roles-switcher">
            <div className="roles-tab-list" role="tablist" aria-label="HumaveliOS role portals">
              {ROLE_PORTALS.map((portal) => (
                <button
                  key={portal.id}
                  type="button"
                  role="tab"
                  aria-selected={selectedRole === portal.id}
                  className={`role-tab-btn ${selectedRole === portal.id ? 'is-active' : ''}`}
                  onClick={() => setSelectedRole(portal.id)}
                >
                  <span style={{ fontWeight: 700, fontSize: '1.02rem', color: 'var(--text-primary)' }}>
                    {portal.title}
                  </span>
                  <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                    {portal.tagline}
                  </span>
                </button>
              ))}
            </div>

            <div className="role-detail-panel" role="tabpanel">
              <div>
                <span className="status-pill status-pill--info">Server-Verified Role Scope</span>
                <h3 style={{ fontSize: '1.65rem', marginTop: '0.9rem' }}>{activePortal.title}</h3>
                <p style={{ color: 'var(--text-secondary)', marginTop: '0.6rem', fontSize: '1rem', lineHeight: 1.65 }}>
                  {activePortal.summary}
                </p>

                <div className="role-capabilities-grid" style={{ marginTop: '1.6rem' }}>
                  {activePortal.capabilities.map((cap) => (
                    <div
                      key={cap}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '0.6rem',
                        padding: '0.85rem 1rem',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--bg-page)',
                        border: '1px solid var(--border-subtle)',
                        fontSize: '0.88rem',
                      }}
                    >
                      <CheckCircle2 size={16} color="var(--brand-primary)" style={{ flexShrink: 0, marginTop: '2px' }} />
                      <span>{cap}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div
                style={{
                  padding: '0.95rem 1.15rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-lavender-soft)',
                  border: '1px solid var(--brand-primary-border)',
                  fontSize: '0.85rem',
                  color: 'var(--text-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.6rem',
                }}
              >
                <Lock size={16} color="var(--brand-primary)" style={{ flexShrink: 0 }} />
                <span>{activePortal.accessRule}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 08 — AI-ASSISTED WORKFLOWS */}
      <section className="section-band section-band--surface" id="ai-workflows">
        <div className="container">
          <Reveal className="section-header">
            <div className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              <span>Responsible AI Assistance</span>
            </div>
            <h2 className="section-title">AI that assists people. Humans who make decisions.</h2>
            <p className="section-subtitle">
              HumaveliOS uses structured AI-assisted generation to accelerate 30-60-90 day onboarding
              planning — while keeping every decision, edit and approval firmly in human hands.
            </p>
          </Reveal>

          <div className="ai-steps-grid">
            {[
              {
                step: '01',
                title: 'AI suggests an onboarding plan',
                desc: 'Generates a role-, department- and seniority-tailored 30-60-90 day roadmap with mentor context.',
              },
              {
                step: '02',
                title: 'HR reviews and edits it',
                desc: 'HR leaders add, refine or remove tasks and adjust target days before anything goes live.',
              },
              {
                step: '03',
                title: 'HR approves the plan',
                desc: 'Nothing is finalized without explicit HR or manager review and audit logging.',
              },
              {
                step: '04',
                title: 'Tasks are assigned & tracked',
                desc: 'New hires check off milestones as completion updates and Friction Radar watches for stalls.',
              },
            ].map((item, idx) => (
              <Reveal key={item.step} className="ai-step-card" delay={idx * 60}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--brand-primary)', fontSize: '0.85rem' }}>
                    STEP {item.step}
                  </span>
                  <Sparkles size={16} color="var(--signal-amber)" aria-hidden="true" />
                </div>
                <h3 style={{ fontSize: '1.1rem' }}>{item.title}</h3>
                <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.58 }}>
                  {item.desc}
                </p>
              </Reveal>
            ))}
          </div>

          <Reveal className="ai-guardrail-banner" delay={140}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
              <ShieldCheck size={22} color="var(--brand-primary)" style={{ flexShrink: 0 }} />
              <div>
                <strong style={{ display: 'block', fontSize: '0.96rem' }}>Non-negotiable AI guardrail</strong>
                <span style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                  HumaveliOS never uses AI to independently decide hiring, firing, compensation or employee ratings.
                </span>
              </div>
            </div>
            <Link to="/security" className="btn btn-secondary btn-sm">
              Review governance &amp; security
            </Link>
          </Reveal>
        </div>
      </section>

      {/* SECTION 09 — SECURITY AND TRUST */}
      <section className="section-band">
        <div className="container">
          <Reveal className="section-header">
            <div className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              <span>Security &amp; Trust</span>
            </div>
            <h2 className="section-title">People data deserves serious protection.</h2>
            <p className="section-subtitle">
              Built with server-side access enforcement, salted cryptographic password hashing and
              auditability — designed around real operational security rather than marketing badges.
            </p>
          </Reveal>

          <div className="security-grid">
            {SECURITY_ITEMS.map((item, idx) => {
              const Icon = item.icon;
              return (
                <Reveal key={item.title} className="security-item" delay={idx * 45}>
                  <Icon size={20} color="var(--brand-primary)" aria-hidden="true" />
                  <h3 style={{ fontSize: '1.05rem', marginTop: '0.2rem' }}>{item.title}</h3>
                  <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.58 }}>
                    {item.desc}
                  </p>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 10 — FINAL CTA */}
      <section className="final-cta-section">
        <SectionAura />
        <div className="container">
          <div className="final-cta-inner">
            <div className="eyebrow" style={{ color: '#E9B85C' }}>
              <Radar size={14} aria-hidden="true" />
              <span>Ready when your team is</span>
            </div>
            <h2>Make people operations work better.</h2>
            <p>
              Bring your employee lifecycle, hiring and workforce intelligence together with HumaveliOS.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0.85rem', marginTop: '0.5rem' }}>
              <Link to="/demo" className="btn btn-violet btn-lg">
                <span>Request a Demo</span>
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <Link
                to="/platform"
                className="btn btn-secondary btn-lg"
                style={{ background: 'rgba(255,255,255,0.1)', color: '#FFFFFF', borderColor: 'rgba(255,255,255,0.22)' }}
              >
                <span>Explore the Platform</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
