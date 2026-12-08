import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { usePageMeta } from '../../lib/seo';

export function AboutPage() {
  usePageMeta({
    title: 'About — HumaveliOS',
    description:
      'Why we are building HumaveliOS: bringing clarity, operational trust and Friction Radar intelligence to growing companies.',
    path: '/about',
  });

  return (
    <>
      <section className="page-hero">
        <div className="container-narrow">
          <div className="section-header" style={{ marginBottom: 0 }}>
            <div className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              <span>About HumaveliOS</span>
            </div>
            <h1 className="section-title" style={{ fontSize: 'clamp(2.2rem, 4.2vw, 3.5rem)' }}>
              Clarity and trust over feature bloat.
            </h1>
            <p className="section-subtitle">
              HumaveliOS is an HR operations, recruitment and workforce intelligence platform built for
              growing companies of roughly 20 to 500 people, starting in India.
            </p>
          </div>
        </div>
      </section>

      <section className="section-band">
        <div className="container-narrow" style={{ display: 'grid', gap: '2rem' }}>
          <div className="surface-card" style={{ padding: '2rem', display: 'grid', gap: '1rem' }}>
            <h2 style={{ fontSize: '1.45rem' }}>Why we built Friction Radar</h2>
            <p style={{ color: 'var(--text-secondary)', lineHeight: 1.7 }}>
              Growing companies rarely fail because they lack another chart. Operational drag happens
              when an onboarding milestone quietly slips, a promising candidate waits two weeks without
              feedback, or quarterly goals go untouched for a month. HumaveliOS surfaces those signals
              early with clear evidence, a responsible owner and a concrete next move.
            </p>
          </div>

          <div className="surface-card" style={{ padding: '2rem', display: 'grid', gap: '1rem' }}>
            <h2 style={{ fontSize: '1.45rem' }}>Our product principles</h2>
            <ul style={{ display: 'grid', gap: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.65 }}>
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>Honest data over vanity metrics:</strong>{' '}
                Missing values stay visibly missing rather than masked as zero; demo previews are always
                clearly labeled.
              </li>
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>Human-in-the-loop AI:</strong>{' '}
                AI accelerates 30-60-90 onboarding planning, while HR reviews, edits and approves every
                output. AI never makes automated hiring, firing or compensation decisions.
              </li>
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>Server-enforced boundaries:</strong>{' '}
                Employees, managers, HR and administrators operate within clear server-verified roles.
              </li>
            </ul>
          </div>

          <div>
            <Link to="/demo" className="btn btn-primary">
              <span>Request a Demo</span>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
