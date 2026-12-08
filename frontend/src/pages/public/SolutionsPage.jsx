import { Link } from 'react-router-dom';
import { ArrowRight, Building2, Shield, Users } from 'lucide-react';
import { usePageMeta } from '../../lib/seo';

export function SolutionsPage() {
  usePageMeta({
    title: 'Solutions — HumaveliOS',
    description:
      'Built for growing businesses of 20–500 employees starting in India, giving founders, HR leaders, managers and employees one clear HR workspace.',
    path: '/solutions',
  });

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="section-header" style={{ marginBottom: 0 }}>
            <div className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              <span>Solutions by Team &amp; Role</span>
            </div>
            <h1 className="section-title" style={{ fontSize: 'clamp(2.2rem, 4.2vw, 3.6rem)' }}>
              Built for growing teams of 20 to 500 people.
            </h1>
            <p className="section-subtitle">
              When spreadsheets stop scaling and heavyweight enterprise suites feel bloated, HumaveliOS
              gives founders, HR teams and managers one structured workspace with clear next actions.
            </p>
          </div>
        </div>
      </section>

      <section className="section-band">
        <div className="container" style={{ display: 'grid', gap: '1.75rem' }}>
          <article id="hr-leaders" className="surface-card" style={{ padding: '2rem', display: 'grid', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div className="module-icon-badge"><Building2 size={20} /></div>
              <div>
                <h2 style={{ fontSize: '1.45rem' }}>For Founders &amp; HR Leaders</h2>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>Operational clarity across hiring, onboarding and retention</p>
              </div>
            </div>
            <p style={{ color: 'var(--text-secondary)', lineHeight: 1.65 }}>
              Manage employee records, candidate pipelines, 30-60-90 day onboarding plans and exit
              transitions in one system — while Friction Radar flags stalled hires, overdue onboarding
              items and stale goals before they compound.
            </p>
          </article>

          <article id="managers" className="surface-card" style={{ padding: '2rem', display: 'grid', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div className="module-icon-badge"><Users size={20} /></div>
              <div>
                <h2 style={{ fontSize: '1.45rem' }}>For Managers &amp; Employees</h2>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>Focused daily portals without administrative clutter</p>
              </div>
            </div>
            <p style={{ color: 'var(--text-secondary)', lineHeight: 1.65 }}>
              Managers track team goals and new-hire onboarding milestones; employees view their own
              linked profile, check off onboarding tasks and update goal progress with strict
              server-enforced privacy boundaries.
            </p>
          </article>

          <article className="surface-card" style={{ padding: '2rem', display: 'grid', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div className="module-icon-badge"><Shield size={20} /></div>
              <div>
                <h2 style={{ fontSize: '1.45rem' }}>For IT &amp; Workspace Administrators</h2>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>Governance, role provisioning and audit trails</p>
              </div>
            </div>
            <p style={{ color: 'var(--text-secondary)', lineHeight: 1.65 }}>
              Provision accounts, assign Admin/HR/Manager/Employee roles, link employee profiles and
              inspect server-recorded audit events across authentication and HR modules.
            </p>
          </article>

          <div style={{ display: 'flex', justifyContent: 'flex-start', marginTop: '0.5rem' }}>
            <Link to="/demo" className="btn btn-primary">
              <span>Discuss your team’s workflow</span>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
