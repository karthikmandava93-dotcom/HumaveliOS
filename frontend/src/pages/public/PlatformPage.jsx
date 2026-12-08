import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  CheckSquare,
  GitBranch,
  Sparkles,
  Target,
  Users,
} from 'lucide-react';
import { ProductExperiencePreview } from '../../components/marketing/ProductExperiencePreview';
import { usePageMeta } from '../../lib/seo';

const MODULES = [
  {
    id: 'employees',
    title: 'Employees 360',
    icon: Users,
    summary:
      'Centralized employee directory with structured designations, departments, employment types, locations, reporting managers and profile completeness.',
    points: [
      'Search across employee ID, name, email, designation and skills',
      'Track active vs inactive status and manager reporting chains',
      'Employee-scoped self-view via /employees/me',
    ],
  },
  {
    id: 'onboarding',
    title: '30-60-90 Day Onboarding',
    icon: CheckSquare,
    summary:
      'Role- and seniority-aware 30-60-90 day onboarding plans with Day 30, Day 60 and Day 90 milestone dates and category checklists.',
    points: [
      'AI-assisted roadmap suggestion reviewed and edited by HR',
      'Custom task addition, editing and employee completion check-off',
      'Real-time completion percentage and Attention flagging',
    ],
  },
  {
    id: 'recruitment',
    title: 'Recruitment & ATS',
    icon: Briefcase,
    summary:
      'Structured candidate tracking across Applied, Screening, Interview, Offer, Hired, Rejected and Withdrawn stages.',
    points: [
      'Bulk candidate CSV import with row-level duplicate and date validation',
      'Source effectiveness and Applied-to-Hired funnel analytics',
      'Stage bottleneck detection fed directly to Friction Radar',
    ],
  },
  {
    id: 'goals',
    title: 'Performance & Goals',
    icon: Target,
    summary:
      'Cycle-based goals with ownership, priority levels, due dates and transparent progress tracking.',
    points: [
      'Statuses across Not Started, In Progress, Completed and On Hold',
      'Employees update progress and status on their own goals',
      'Stale or overdue goals automatically surface in Friction Radar',
    ],
  },
  {
    id: 'analytics',
    title: 'People Analytics',
    icon: BarChart3,
    summary:
      'Actionable workforce metrics calculated directly from recorded employee, candidate and lifecycle records.',
    points: [
      'Headcount, active rate, 12-month hiring trend and tenure distribution',
      'Department, location and employment-type breakdowns',
      'Automated data-quality diagnostics for missing manager or profile fields',
    ],
  },
  {
    id: 'lifecycle',
    title: 'Lifecycle & Exits',
    icon: GitBranch,
    summary:
      'Track transitions across Onboarding, Active, On Leave, Offboarding and Exited with validated exit dates and reasons.',
    points: [
      'Records exit dates, exit reasons and HR exit notes',
      'Synchronizes active status with directory records',
      'Summarizes 90-day joiners and recorded exit patterns',
    ],
  },
];

export function PlatformPage() {
  usePageMeta({
    title: 'Platform Overview — HumaveliOS',
    description:
      'Explore Employees 360, 30-60-90 Onboarding, Recruitment ATS, Performance & Goals, People Analytics and Lifecycle Management inside HumaveliOS.',
    path: '/platform',
  });

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="section-header" style={{ marginBottom: 0 }}>
            <div className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              <span>HumaveliOS Platform</span>
            </div>
            <h1 className="section-title" style={{ fontSize: 'clamp(2.2rem, 4.2vw, 3.6rem)' }}>
              Everything your people operations need. In one workspace.
            </h1>
            <p className="section-subtitle">
              Built as one connected HR operations core — eliminating disconnected spreadsheets across
              employee records, hiring, onboarding, goals, exits and workforce intelligence.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '0.5rem' }}>
              <Link to="/demo" className="btn btn-primary">
                <span>Request a Demo</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link to="/friction-radar" className="btn btn-secondary">
                <span>Explore Friction Radar</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="section-band">
        <div className="container">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem' }}>
            {MODULES.map((mod) => {
              const Icon = mod.icon;
              return (
                <article key={mod.id} id={mod.id} className="surface-card" style={{ padding: '1.75rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <div className="module-icon-badge" aria-hidden="true">
                    <Icon size={20} />
                  </div>
                  <h2 style={{ fontSize: '1.3rem' }}>{mod.title}</h2>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.94rem', lineHeight: 1.6 }}>
                    {mod.summary}
                  </p>
                  <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: 'auto', paddingTop: '0.75rem', borderTop: '1px solid var(--border-subtle)', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                    {mod.points.map((pt) => (
                      <li key={pt}>• {pt}</li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="section-band section-band--surface" id="ai-workflows">
        <div className="container">
          <div className="section-header">
            <div className="eyebrow">
              <Sparkles size={14} aria-hidden="true" />
              <span>Human-Approved AI Assistance</span>
            </div>
            <h2 className="section-title">AI suggests the onboarding roadmap. HR stays in control.</h2>
            <p className="section-subtitle">
              HumaveliOS accelerates onboarding setup by drafting role-specific Day 30, Day 60 and Day 90
              tasks. HR reviews, edits and approves every plan before assignment — and AI never makes
              autonomous hiring, compensation or rating decisions.
            </p>
          </div>
          <ProductExperiencePreview />
        </div>
      </section>
    </>
  );
}
