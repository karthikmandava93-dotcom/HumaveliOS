import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Radar, SlidersHorizontal } from 'lucide-react';
import { FrictionRadarPreview } from '../../components/marketing/FrictionRadarPreview';
import { usePageMeta } from '../../lib/seo';

const RULES = [
  {
    name: 'Overdue Onboarding Tasks',
    trigger: 'Incomplete onboarding task past its Day 30 / 60 / 90 target date',
    action: 'Follow up with new hire, assigned mentor, or department manager to unblock.',
  },
  {
    name: 'Stalled Recruitment Candidates',
    trigger: 'Active candidate (Applied, Screening, Interview, Offer) un-updated past threshold',
    action: 'Check pipeline status with recruiter or hiring manager to advance or close.',
  },
  {
    name: 'Overdue & Stale Goals',
    trigger: 'Incomplete goal past due date or un-updated past stale-days threshold',
    action: 'Schedule check-in with employee and manager to update progress or adjust scope.',
  },
  {
    name: 'Operational Completeness Signals',
    trigger: 'Missing manager assignments or incomplete required employee fields',
    action: 'Update directory metadata so reporting and analytics stay accurate.',
  },
];

export function FrictionRadarPage() {
  usePageMeta({
    title: 'Friction Radar — HumaveliOS',
    description:
      'See the friction and know the next move. Friction Radar surfaces overdue onboarding, stale goals and stalled hiring candidates with evidence and ownership.',
    path: '/friction-radar',
  });

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="section-header" style={{ marginBottom: 0 }}>
            <div className="eyebrow">
              <Radar size={14} aria-hidden="true" />
              <span>Signature Intelligence</span>
            </div>
            <h1 className="section-title" style={{ fontSize: 'clamp(2.2rem, 4.2vw, 3.6rem)' }}>
              See the friction. Know the next move.
            </h1>
            <p className="section-subtitle">
              Most HR platforms display passive charts. Friction Radar explains what needs attention,
              cites the exact evidence, assigns an owner and tracks resolution status from Open to
              Resolved.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '0.5rem' }}>
              <Link to="/demo" className="btn btn-primary">
                <span>Book a Friction Radar Walkthrough</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link to="/login" className="btn btn-secondary">
                <span>Sign in to Live Workspace</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="section-band">
        <div className="container">
          <FrictionRadarPreview />
        </div>
      </section>

      <section className="section-band section-band--surface">
        <div className="container">
          <div className="section-header">
            <div className="eyebrow">
              <SlidersHorizontal size={14} aria-hidden="true" />
              <span>Deterministic Detection Rules</span>
            </div>
            <h2 className="section-title">Evidence-first signals, never opaque black boxes.</h2>
            <p className="section-subtitle">
              Every finding in Friction Radar maps directly to underlying HR records and configurable
              day thresholds so teams can trust why an alert appeared.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.25rem' }}>
            {RULES.map((rule) => (
              <div key={rule.name} className="surface-card" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <CheckCircle2 size={18} color="var(--brand-primary)" />
                <h3 style={{ fontSize: '1.12rem' }}>{rule.name}</h3>
                <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                  <strong>Trigger:</strong> {rule.trigger}
                </p>
                <p style={{ fontSize: '0.86rem', color: 'var(--text-primary)' }}>
                  <strong>Next move:</strong> {rule.action}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
