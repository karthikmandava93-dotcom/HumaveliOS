import { Link } from 'react-router-dom';
import { Lock, ShieldCheck, FileText, Database } from 'lucide-react';
import { usePageMeta } from '../../lib/seo';

export function PrivacyPage() {
  usePageMeta({
    title: 'Privacy Policy — HumaveliOS',
    description: 'How HumaveliOS handles demo inquiry data and organization-scoped HR operations records.',
    path: '/privacy',
  });

  return (
    <section className="section-band">
      <div className="container-narrow" style={{ display: 'grid', gap: '1.75rem' }}>
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" /><span>Legal</span></div>
          <h1 className="section-title" style={{ marginTop: '0.6rem' }}>Privacy Policy</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: '0.4rem' }}>
            Effective date: December 2026
          </p>
        </div>

        <div className="surface-card" style={{ padding: '2rem', display: 'grid', gap: '1.1rem', color: 'var(--text-secondary)', lineHeight: 1.7 }}>
          <h2 style={{ fontSize: '1.25rem' }}>1. Information we collect</h2>
          <p>
            When you request a demo on HumaveliOS, we collect the contact details you submit (full name,
            work email, company name, company size, role and optional message) solely to respond to your
            demo request and coordinate product walkthroughs.
          </p>
          <h2 style={{ fontSize: '1.25rem' }}>2. HR Workspace records</h2>
          <p>
            Within authenticated HumaveliOS workspaces, employee profiles, onboarding tasks, goals,
            recruitment records and lifecycle records are controlled by the customer organization and
            isolated behind server-verified role permissions.
          </p>
          <h2 style={{ fontSize: '1.25rem' }}>3. Data protection &amp; access rights</h2>
          <p>
            HumaveliOS is designed for growing teams starting in India, aligning with principles of
            purpose limitation, data minimization and access/correction transparency under India’s
            Digital Personal Data Protection (DPDP) framework.
          </p>
          <h2 style={{ fontSize: '1.25rem' }}>4. Logging &amp; retention</h2>
          <p>
            Personal details submitted through the demo form are stored in the application database and
            are never printed to server logs.
          </p>
        </div>
      </div>
    </section>
  );
}

export function TermsPage() {
  usePageMeta({
    title: 'Terms of Service — HumaveliOS',
    description: 'Terms governing use of the HumaveliOS public website and HR operations workspace.',
    path: '/terms',
  });

  return (
    <section className="section-band">
      <div className="container-narrow" style={{ display: 'grid', gap: '1.75rem' }}>
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" /><span>Legal</span></div>
          <h1 className="section-title" style={{ marginTop: '0.6rem' }}>Terms of Service</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: '0.4rem' }}>
            Effective date: December 2026
          </p>
        </div>

        <div className="surface-card" style={{ padding: '2rem', display: 'grid', gap: '1.1rem', color: 'var(--text-secondary)', lineHeight: 1.7 }}>
          <h2 style={{ fontSize: '1.25rem' }}>1. Scope of service</h2>
          <p>
            HumaveliOS provides HR operations, recruitment pipeline tracking, 30-60-90 onboarding and
            Friction Radar operational workflows for authorized organization users.
          </p>
          <h2 style={{ fontSize: '1.25rem' }}>2. Human decision responsibility</h2>
          <p>
            AI-assisted onboarding suggestions are advisory drafts that require human HR review and
            approval. Customer organizations remain solely responsible for all employment, hiring,
            compensation and performance decisions.
          </p>
          <h2 style={{ fontSize: '1.25rem' }}>3. Acceptable use &amp; accounts</h2>
          <p>
            Access to authenticated portals requires valid credentials provisioned by an organization
            administrator. Unauthorized access attempts or probing of other users’ records is strictly
            prohibited.
          </p>
          <h2 style={{ fontSize: '1.25rem' }}>4. Demonstration previews</h2>
          <p>
            Public interactive previews on the marketing website display illustrative sample data and do
            not represent any real organization or employee.
          </p>
        </div>
      </div>
    </section>
  );
}

export function SecurityPage() {
  usePageMeta({
    title: 'Security — HumaveliOS',
    description:
      'Verified security architecture of HumaveliOS: server-side RBAC, PBKDF2-HMAC-SHA256 hashing, audit logging and employee data isolation.',
    path: '/security',
  });

  return (
    <>
      <section className="page-hero">
        <div className="container-narrow">
          <div className="section-header" style={{ marginBottom: 0 }}>
            <div className="eyebrow">
              <ShieldCheck size={14} aria-hidden="true" />
              <span>Security Architecture</span>
            </div>
            <h1 className="section-title" style={{ fontSize: 'clamp(2.2rem, 4.2vw, 3.5rem)' }}>
              People data deserves serious protection.
            </h1>
            <p className="section-subtitle">
              We publish only verifiable security controls implemented in HumaveliOS today — without
              claiming third-party certifications or audits we have not completed.
            </p>
          </div>
        </div>
      </section>

      <section className="section-band">
        <div className="container-narrow" style={{ display: 'grid', gap: '1.25rem' }}>
          {[
            {
              icon: Lock,
              title: 'Salted Password Hashing & Signed Sessions',
              body: 'User passwords are stored using salted PBKDF2-HMAC-SHA256 (310,000 iterations) and verified in constant time. Authenticated sessions use HMAC-SHA256 signed bearer tokens with configurable TTL.',
            },
            {
              icon: ShieldCheck,
              title: 'Server-Side Role-Based Access Control',
              body: 'Every protected FastAPI route validates the user’s role (admin, hr, manager, employee) on the server. Employees are restricted to their own linked profile, onboarding plan and goals.',
            },
            {
              icon: FileText,
              title: 'Audit Logging',
              body: 'Authentication successes/failures, user provisioning, role updates, goal changes, onboarding generations, candidate imports and lifecycle transitions are written to the server audit_logs table.',
            },
            {
              icon: Database,
              title: 'Clean Input Validation & Data Isolation',
              body: 'Pydantic schemas validate request payloads across all endpoints, and CSV candidate imports enforce row limits, duplicate checks and stage/date validation.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="surface-card" style={{ padding: '1.75rem', display: 'flex', gap: '1rem', alignItems: 'flex-start' }}>
                <div className="module-icon-badge" style={{ flexShrink: 0 }}><Icon size={20} /></div>
                <div>
                  <h2 style={{ fontSize: '1.2rem' }}>{item.title}</h2>
                  <p style={{ color: 'var(--text-secondary)', marginTop: '0.4rem', lineHeight: 1.65 }}>
                    {item.body}
                  </p>
                </div>
              </div>
            );
          })}

          <div style={{ marginTop: '0.75rem' }}>
            <Link to="/demo" className="btn btn-primary">
              Schedule a Security &amp; Product Walkthrough
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
