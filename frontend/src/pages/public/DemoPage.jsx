import { useState } from 'react';
import { CheckCircle2, AlertCircle, Lock, Mail, MessageCircle, Radar } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { usePageMeta } from '../../lib/seo';
import { buildWhatsAppUrl } from '../../lib/whatsapp';

const COMPANY_SIZES = ['1–19', '20–50', '51–150', '151–300', '301–500', '500+'];
const ROLES = [
  'Founder / CEO',
  'HR Lead / Head of People',
  'HR Administrator / Generalist',
  'Talent Acquisition / Recruiter',
  'Engineering / Operations Manager',
  'Other',
];

const INITIAL_FORM = {
  full_name: '',
  work_email: '',
  company_name: '',
  company_size: '20–50',
  role: 'HR Lead / Head of People',
  message: '',
  website: '', // honeypot spam field
};

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function DemoPage() {
  const [form, setForm] = useState(INITIAL_FORM);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [confirmation, setConfirmation] = useState(null);

  usePageMeta({
    title: 'Request a Demo — HumaveliOS',
    description:
      'Schedule a HumaveliOS walkthrough for your HR operations, onboarding, recruitment and Friction Radar workflows.',
    path: '/demo',
  });

  const validate = () => {
    const next = {};
    if (!form.full_name.trim() || form.full_name.trim().length < 2) {
      next.full_name = 'Please enter your full name.';
    }
    if (!isValidEmail(form.work_email)) {
      next.work_email = 'Please enter a valid work email address.';
    }
    if (!form.company_name.trim() || form.company_name.trim().length < 2) {
      next.company_name = 'Please enter your company name.';
    }
    if (!form.company_size) {
      next.company_size = 'Please select your company size.';
    }
    if (!form.role) {
      next.role = 'Please select your role.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    if (!validate()) return;

    setSubmitting(true);
    try {
      const res = await apiRequest('/demo-requests', {
        method: 'POST',
        auth: false,
        body: {
          full_name: form.full_name.trim(),
          work_email: form.work_email.trim(),
          company_name: form.company_name.trim(),
          company_size: form.company_size,
          role: form.role,
          message: form.message.trim() || null,
          honeypot: form.website,
        },
      });
      setConfirmation(res);
      setForm(INITIAL_FORM);
    } catch (err) {
      setSubmitError(err.message || 'Could not submit your demo request. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="demo-layout">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div className="eyebrow">
                <span className="eyebrow-dot" aria-hidden="true" />
                <span>Request a Demo</span>
              </div>
              <h1 className="section-title" style={{ fontSize: 'clamp(2.1rem, 4vw, 3.3rem)' }}>
                See HumaveliOS tailored to your people operations.
              </h1>
              <p className="section-subtitle">
                Share a few details about your team and what you want to improve — from onboarding and
                candidate tracking to Friction Radar signals.
              </p>

              <div style={{ display: 'grid', gap: '0.9rem', marginTop: '0.5rem' }}>
                <div className="surface-card" style={{ padding: '1rem 1.2rem', display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
                  <Radar size={18} color="var(--brand-primary)" style={{ marginTop: '2px', flexShrink: 0 }} />
                  <div>
                    <strong style={{ fontSize: '0.94rem' }}>Live Friction Radar walkthrough</strong>
                    <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                      Inspect how overdue onboarding, stale goals and candidate delays are surfaced with owners.
                    </p>
                  </div>
                </div>
                <div className="surface-card" style={{ padding: '1rem 1.2rem', display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
                  <Lock size={18} color="var(--brand-primary)" style={{ marginTop: '2px', flexShrink: 0 }} />
                  <div>
                    <strong style={{ fontSize: '0.94rem' }}>Role-scoped portals review</strong>
                    <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                      Walk through Employee, Manager, HR and Admin access boundaries.
                    </p>
                  </div>
                </div>
                <div className="surface-card" style={{ padding: '1rem 1.2rem', display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
                  <MessageCircle size={18} color="#25D366" style={{ marginTop: '2px', flexShrink: 0 }} />
                  <div>
                    <strong style={{ fontSize: '0.94rem' }}>Prefer instant chat? Contact us on WhatsApp</strong>
                    <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                      Reach Sales &amp; Support directly on{' '}
                      <a
                        href={buildWhatsAppUrl('Hi HumaveliOS team, I would like to request a demo.')}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: 'var(--brand-primary)', fontWeight: 600, textDecoration: 'underline' }}
                      >
                        +91 95058 84612
                      </a>
                      .
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="demo-form-card">
              {confirmation ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', paddingBlock: '1rem' }} role="status" aria-live="polite">
                  <div style={{ width: 48, height: 48, borderRadius: '50%', background: 'var(--status-success-bg)', color: 'var(--status-success)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <CheckCircle2 size={26} />
                  </div>
                  <h2 style={{ fontSize: '1.55rem' }}>Demo request received</h2>
                  <p style={{ color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                    {confirmation.message}
                  </p>
                  <div style={{ padding: '0.9rem 1rem', borderRadius: 'var(--radius-sm)', background: 'var(--bg-page)', border: '1px solid var(--border-subtle)', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    <div><strong>Reference ID:</strong> #{confirmation.request_id}</div>
                    <div>
                      <strong>Email notification:</strong>{' '}
                      {confirmation.email_sent
                        ? 'Confirmation email dispatched.'
                        : 'Saved in the HumaveliOS database (outbound SMTP is not configured in this environment).'}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ alignSelf: 'flex-start' }}
                    onClick={() => setConfirmation(null)}
                  >
                    Submit another request
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
                  <div>
                    <h2 style={{ fontSize: '1.4rem' }}>Book a walkthrough</h2>
                    <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                      All fields marked * are required.
                    </p>
                  </div>

                  {/* Honeypot field for spam protection */}
                  <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, overflow: 'hidden' }}>
                    <label htmlFor="demo-website">Website</label>
                    <input
                      id="demo-website"
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={form.website}
                      onChange={(e) => setForm({ ...form, website: e.target.value })}
                    />
                  </div>

                  <div className="form-grid-2">
                    <div className="form-field">
                      <label htmlFor="demo-full-name" className="form-label">Full name *</label>
                      <input
                        id="demo-full-name"
                        type="text"
                        className="form-input"
                        placeholder="Priya Sharma"
                        value={form.full_name}
                        onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                        required
                      />
                      {errors.full_name && <span className="form-error">{errors.full_name}</span>}
                    </div>

                    <div className="form-field">
                      <label htmlFor="demo-work-email" className="form-label">Work email *</label>
                      <input
                        id="demo-work-email"
                        type="email"
                        className="form-input"
                        placeholder="priya@company.in"
                        value={form.work_email}
                        onChange={(e) => setForm({ ...form, work_email: e.target.value })}
                        required
                      />
                      {errors.work_email && <span className="form-error">{errors.work_email}</span>}
                    </div>
                  </div>

                  <div className="form-grid-2">
                    <div className="form-field">
                      <label htmlFor="demo-company" className="form-label">Company name *</label>
                      <input
                        id="demo-company"
                        type="text"
                        className="form-input"
                        placeholder="Acme Systems Pvt Ltd"
                        value={form.company_name}
                        onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                        required
                      />
                      {errors.company_name && <span className="form-error">{errors.company_name}</span>}
                    </div>

                    <div className="form-field">
                      <label htmlFor="demo-size" className="form-label">Company size *</label>
                      <select
                        id="demo-size"
                        className="form-select"
                        value={form.company_size}
                        onChange={(e) => setForm({ ...form, company_size: e.target.value })}
                      >
                        {COMPANY_SIZES.map((s) => (
                          <option key={s} value={s}>
                            {s} employees
                          </option>
                        ))}
                      </select>
                      {errors.company_size && <span className="form-error">{errors.company_size}</span>}
                    </div>
                  </div>

                  <div className="form-field">
                    <label htmlFor="demo-role" className="form-label">Your role *</label>
                    <select
                      id="demo-role"
                      className="form-select"
                      value={form.role}
                      onChange={(e) => setForm({ ...form, role: e.target.value })}
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    {errors.role && <span className="form-error">{errors.role}</span>}
                  </div>

                  <div className="form-field">
                    <label htmlFor="demo-message" className="form-label">What would you like to focus on?</label>
                    <textarea
                      id="demo-message"
                      rows={4}
                      className="form-textarea"
                      placeholder="Tell us about your team size, current HR tools, or specific priorities (onboarding, ATS, Friction Radar)..."
                      value={form.message}
                      onChange={(e) => setForm({ ...form, message: e.target.value })}
                    />
                  </div>

                  {submitError && (
                    <div
                      role="alert"
                      style={{
                        padding: '0.8rem 1rem',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--status-danger-bg)',
                        color: 'var(--status-danger)',
                        fontSize: '0.86rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                      }}
                    >
                      <AlertCircle size={16} style={{ flexShrink: 0 }} />
                      <span>{submitError}</span>
                    </div>
                  )}

                  <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
                    <Mail size={16} aria-hidden="true" />
                    <span>{submitting ? 'Submitting request...' : 'Request a Demo'}</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
