import '../../styles/pricing.css';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Calculator, Check, ChevronDown, Minus, ShieldCheck, Sparkles } from 'lucide-react';
import { SectionAura } from '../../components/brand/SectionAura';
import {
  ANNUAL_SAVINGS_PERCENT,
  COMPARISON_FEATURES,
  FREE_TRIAL_DAYS,
  MONTHLY_COMPANY_MINIMUM,
  PRICING_FAQS,
  PRICING_PLANS,
  calculateSubscriptionEstimate,
  formatInr,
  featureAvailability,
} from '../../lib/pricing';
import { usePageMeta } from '../../lib/seo';

const EMPLOYEE_PRESETS = [10, 25, 50, 100, 250];

export function PricingPage() {
  const [billingPeriod, setBillingPeriod] = useState('monthly'); // 'monthly' | 'annual'
  const [calcPlanId, setCalcPlanId] = useState('growth'); // 'starter' | 'growth'
  const [calcBilling, setCalcBilling] = useState('monthly'); // 'monthly' | 'annual'
  const [employeeCount, setEmployeeCount] = useState(50);
  const [openFaqIndex, setOpenFaqIndex] = useState(0);

  usePageMeta({
    title: 'Pricing — HumaveliOS',
    description:
      'Simple, transparent per-employee pricing for HumaveliOS Starter, Growth and Enterprise plans with a 30-day free trial and 20% annual billing savings.',
    path: '/pricing',
  });

  const estimate = useMemo(
    () =>
      calculateSubscriptionEstimate({
        planId: calcPlanId,
        billingPeriod: calcBilling,
        employeeCount,
      }),
    [calcPlanId, calcBilling, employeeCount]
  );

  const handleHeroBillingChange = (nextPeriod) => {
    setBillingPeriod(nextPeriod);
    setCalcBilling(nextPeriod);
  };

  return (
    <>
      {/* SECTION 1: HERO & BILLING SELECTOR */}
      <section className="page-hero">
        <div className="container">
          <div className="section-header section-header--center" style={{ marginBottom: 0 }}>
            <div className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              <span>FLEXIBLE PLANS FOR EVERY ORGANIZATION</span>
            </div>
            <h1 className="section-title" style={{ fontSize: 'clamp(2.2rem, 4.2vw, 3.55rem)' }}>
              Simple, Transparent Pricing for Smarter HR
            </h1>
            <p className="section-subtitle" style={{ maxWidth: '40rem' }}>
              Choose the right HumaveliOS plan to streamline HR operations. Proposed launch pricing; final scope and availability are agreed before activation.
            </p>

            <div className="pricing-hero-actions">
              <div className="pricing-billing-switch" role="group" aria-label="Billing period">
                <button
                  type="button"
                  className={`pricing-billing-btn ${billingPeriod === 'monthly' ? 'is-active' : ''}`}
                  aria-pressed={billingPeriod === 'monthly'}
                  onClick={() => handleHeroBillingChange('monthly')}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  className={`pricing-billing-btn ${billingPeriod === 'annual' ? 'is-active' : ''}`}
                  aria-pressed={billingPeriod === 'annual'}
                  onClick={() => handleHeroBillingChange('annual')}
                >
                  <span>Annual</span>
                  <span className="pricing-save-tag">Save {ANNUAL_SAVINGS_PERCENT}%</span>
                </button>
              </div>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                {billingPeriod === 'annual'
                  ? 'Save 20% with annual billing · Paid upfront annually · 30-day trial subject to onboarding agreement'
                  : 'Proposed 30-day trial · ₹999 monthly company minimum on Starter and Growth'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: PRICING CARDS */}
      <section className="section-band">
        <div className="container">
          <div className="pricing-cards-grid">
            {PRICING_PLANS.map((plan) => {
              const isAnnual = billingPeriod === 'annual';
              const displayPrice = plan.isCustom
                ? plan.customPriceLabel
                : isAnnual
                  ? formatInr(plan.annualPerEmployee, { forceTwoDecimals: true })
                  : formatInr(plan.monthlyPerEmployee);

              return (
                <article
                  key={plan.id}
                  className={`pricing-card ${plan.popular ? 'pricing-card--popular' : ''}`}
                >
                  <div>
                    <div className="pricing-card-head">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                        <h2 style={{ fontSize: '1.4rem' }}>{plan.name}</h2>
                        {plan.popular && (
                          <span className="pricing-popular-badge">{plan.badge}</span>
                        )}
                      </div>
                      <p style={{ fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                        {plan.description}
                      </p>
                    </div>

                    <div className="pricing-price-block">
                      {plan.isCustom ? (
                        <>
                          <div className="pricing-amount">{displayPrice}</div>
                          <div className="pricing-billing-note">{plan.customSubtext}</div>
                        </>
                      ) : (
                        <>
                          <div className="pricing-amount-row">
                            <span className="pricing-amount">{displayPrice}</span>
                            <span className="pricing-unit">
                              / employee / {isAnnual ? 'year' : 'month'}
                            </span>
                          </div>
                          <div className="pricing-billing-note">
                            {isAnnual
                              ? 'Save 20% with annual billing (upfront annual payment)'
                              : 'Billed monthly · ₹999 company minimum applies'}
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  <ul className="pricing-feature-list" aria-label={`${plan.name} features`}>
                    {plan.features.map((feat) => (
                      <li key={feat} className="pricing-feature-item">
                        <Check size={16} className="pricing-feature-check" aria-hidden="true" />
                        <span>{feat}{featureAvailability(feat) && <small className="pricing-availability"> — {featureAvailability(feat)}</small>}</span>
                      </li>
                    ))}
                  </ul>

                  <Link
                    to={plan.ctaTo}
                    className={`btn ${plan.popular ? 'btn-violet' : 'btn-primary'}`}
                    style={{ width: '100%' }}
                  >
                    <span>{plan.ctaLabel}</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 5: TRANSPARENT BILLING CONDITIONS */}
      <section className="section-band section-band--surface">
        <div className="container">
          <div className="section-header section-header--center">
            <div className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              <span>Billing Terms</span>
            </div>
            <h2 className="section-title">Transparent Billing. No Surprises.</h2>
            <p className="section-subtitle">
              Clear company minimums, trial timing and upfront annual savings across every subscription.
            </p>
          </div>

          <div className="pricing-conditions-grid">
            <div className="pricing-condition-card">
              <div className="kpi-tile-label">Monthly Minimum</div>
              <strong style={{ fontSize: '1.15rem', fontFamily: 'var(--font-display)' }}>
                {formatInr(MONTHLY_COMPANY_MINIMUM)} / company
              </strong>
              <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                {formatInr(MONTHLY_COMPANY_MINIMUM)} per company minimum on Starter and Growth monthly plans.
              </p>
            </div>

            <div className="pricing-condition-card">
              <div className="kpi-tile-label">Free Trial</div>
              <strong style={{ fontSize: '1.15rem', fontFamily: 'var(--font-display)' }}>
                {FREE_TRIAL_DAYS} Days Free
              </strong>
              <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                30 days to explore HumaveliOS with your team before paid billing begins.
              </p>
            </div>

            <div className="pricing-condition-card">
              <div className="kpi-tile-label">Annual Billing</div>
              <strong style={{ fontSize: '1.15rem', fontFamily: 'var(--font-display)' }}>
                {ANNUAL_SAVINGS_PERCENT}% Annual Savings
              </strong>
              <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                Pay upfront and save 20% compared with 12 monthly bills.
              </p>
            </div>

            <div className="pricing-condition-card">
              <div className="kpi-tile-label">Enterprise</div>
              <strong style={{ fontSize: '1.15rem', fontFamily: 'var(--font-display)' }}>
                Custom Quotation
              </strong>
              <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                Custom quotation determines billing terms, integrations and minimum charges.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 6: INTERACTIVE PRICING CALCULATOR */}
      <section className="section-band section-band--lavender" id="calculator">
        <div className="container">
          <div className="section-header section-header--center">
            <div className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              <span>Cost Estimator</span>
            </div>
            <h2 className="section-title">Estimate Your HR Software Cost</h2>
            <p className="section-subtitle">
              Enter your employee count and compare Monthly vs. Annual upfront billing in real time.
            </p>
          </div>

          <div className="pricing-calc-shell">
            <div className="pricing-calc-controls">
              <div className="form-field">
                <label htmlFor="calc-employee-count" className="form-label">
                  Number of employees
                </label>
                <input
                  id="calc-employee-count"
                  type="number"
                  min={1}
                  max={100000}
                  className="form-input"
                  value={employeeCount}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '') {
                      setEmployeeCount('');
                    } else {
                      setEmployeeCount(Math.max(1, Math.min(100000, Number(val))));
                    }
                  }}
                  onBlur={() => {
                    if (!employeeCount || Number(employeeCount) < 1) setEmployeeCount(1);
                  }}
                />
                <div className="pricing-calc-presets" role="group" aria-label="Employee count presets">
                  {EMPLOYEE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`pricing-preset-btn ${Number(employeeCount) === preset ? 'is-active' : ''}`}
                      onClick={() => setEmployeeCount(preset)}
                    >
                      {preset} employees
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-field">
                <span className="form-label">Select plan</span>
                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${calcPlanId === 'starter' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setCalcPlanId('starter')}
                  >
                    Starter (₹49/mo)
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${calcPlanId === 'growth' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setCalcPlanId('growth')}
                  >
                    Growth (₹99/mo)
                  </button>
                </div>
              </div>

              <div className="form-field">
                <span className="form-label">Billing period</span>
                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${calcBilling === 'monthly' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setCalcBilling('monthly')}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${calcBilling === 'annual' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setCalcBilling('annual')}
                  >
                    Annual (Save 20%)
                  </button>
                </div>
              </div>

              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.55 }}>
                Estimated pricing is based on the selected plan and employee count. Final subscription terms
                are subject to agreement.
              </p>
            </div>

            <div className="pricing-calc-summary" aria-live="polite">
              <div style={{ display: 'grid', gap: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Calculator size={18} color="var(--brand-primary)" />
                  <h3 style={{ fontSize: '1.15rem' }}>Subscription Estimate</h3>
                </div>

                <div className="pricing-calc-row">
                  <span>Selected plan</span>
                  <strong>{estimate.plan.name}</strong>
                </div>
                <div className="pricing-calc-row">
                  <span>Number of employees</span>
                  <strong>{estimate.employeeCount}</strong>
                </div>
                <div className="pricing-calc-row">
                  <span>Price per employee</span>
                  <strong>
                    {estimate.billingPeriod === 'annual'
                      ? `${formatInr(estimate.unitPrice, { forceTwoDecimals: true })} / year`
                      : `${formatInr(estimate.unitPrice)} / month`}
                  </strong>
                </div>
                <div className="pricing-calc-row">
                  <span>Billing period</span>
                  <strong>
                    {estimate.billingPeriod === 'annual' ? 'Annual (upfront)' : 'Monthly'}
                  </strong>
                </div>
              </div>

              <div className="pricing-calc-total">
                <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Estimated Subscription Amount
                </span>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <strong style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(1.8rem, 3vw, 2.35rem)', color: 'var(--text-primary)' }}>
                    {formatInr(estimate.estimatedAmount)}
                  </strong>
                  <span style={{ fontSize: '0.92rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                    / {estimate.billingPeriod === 'annual' ? 'year' : 'month'}
                  </span>
                </div>

                {estimate.minimumApplied && (
                  <p style={{ fontSize: '0.82rem', color: 'var(--brand-primary)', fontWeight: 600 }}>
                    Company minimum of {formatInr(MONTHLY_COMPANY_MINIMUM)}/month applied before any annual discount (calculated per-seat total: {formatInr(estimate.rawMonthlyTotal)}).
                  </p>
                )}

                {estimate.billingPeriod === 'annual' && (
                  <p style={{ fontSize: '0.84rem', color: 'var(--status-success)', fontWeight: 600 }}>
                    Annual savings: {formatInr(estimate.annualSavings)} per year compared with 12 monthly payments.
                  </p>
                )}

                <div style={{ marginTop: '0.65rem' }}>
                  <Link to="/demo" className="btn btn-primary" style={{ width: '100%' }}>
                    <span>Request {FREE_TRIAL_DAYS}-Day Free Trial</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 7: PLAN COMPARISON TABLE */}
      <section className="section-band">
        <div className="container">
          <div className="section-header section-header--center">
            <div className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              <span>Feature Matrix</span>
            </div>
            <h2 className="section-title">Compare Plans and Features</h2>
            <p className="section-subtitle">
              Compare proposed plan benefits. Features under development or planned will be prioritised upon client confirmation with mutually agreed delivery timelines.
            </p>
          </div>

          <div className="data-table-wrap">
            <table className="data-table" aria-label="Compare HumaveliOS plans and features">
              <thead>
                <tr>
                  <th style={{ minWidth: 230 }}>Features</th>
                  <th style={{ textAlign: 'center', minWidth: 130 }}>Starter</th>
                  <th style={{ textAlign: 'center', minWidth: 130 }}>Growth</th>
                  <th style={{ textAlign: 'center', minWidth: 130 }}>Enterprise</th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON_FEATURES.map((row) => (
                  <tr key={row.name}>
                    <td style={{ fontWeight: 500 }}>{row.name}</td>
                    {(['starter', 'growth', 'enterprise']).map((tierKey) => (
                      <td key={tierKey} style={{ textAlign: 'center' }}>
                        {row[tierKey] && featureAvailability(row.name) ? (
                          <span className="pricing-availability">{featureAvailability(row.name)}</span>
                        ) : row[tierKey] ? (
                          <span
                            aria-label="Included"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              width: 24,
                              height: 24,
                              borderRadius: '50%',
                              background: 'var(--brand-primary-soft)',
                              color: 'var(--brand-primary)',
                            }}
                          >
                            <Check size={14} strokeWidth={2.5} aria-hidden="true" />
                          </span>
                        ) : (
                          <span aria-label="Not included" style={{ color: 'var(--text-muted)', display: 'inline-flex' }}>
                            <Minus size={15} aria-hidden="true" />
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* SECTION 8: FREE TRIAL SECTION */}
      <section className="section-band section-band--surface">
        <div className="container">
          <div className="pricing-trial-card">
            <div style={{ display: 'grid', gap: '0.65rem', maxWidth: 620 }}>
              <div className="eyebrow">
                <Sparkles size={14} aria-hidden="true" />
                <span>30-Day Free Trial</span>
              </div>
              <h2 style={{ fontSize: 'clamp(1.65rem, 3vw, 2.3rem)' }}>
                Experience HumaveliOS Before You Commit
              </h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '1rem', lineHeight: 1.6 }}>
                Explore how HumaveliOS simplifies workforce management and helps your organization make better
                HR decisions. Request a 30-day trial, subject to agreed onboarding and feature availability.
              </p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.5rem' }}>
              <Link to="/demo" className="btn btn-primary btn-lg">
                <span>Request Your Free Trial</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Trial terms subject to agreement.
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 9: ENTERPRISE CTA SECTION */}
      <section className="final-cta-section">
        <SectionAura />
        <div className="container">
          <div className="final-cta-inner">
            <div className="eyebrow" style={{ color: '#FAD88E' }}>
              <ShieldCheck size={15} aria-hidden="true" />
              <span>Enterprise Solutions</span>
            </div>
            <h2>Need a Tailored HR Solution?</h2>
            <p>
              Every organization has different workforce requirements. Let&apos;s discuss how HumaveliOS can
              support your business with advanced analytics, integrations and dedicated assistance.
            </p>
            <Link to="/demo" className="btn btn-violet btn-lg">
              <span>Talk to Our Team</span>
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* SECTION 10: FAQ SECTION */}
      <section className="section-band">
        <div className="container">
          <div className="section-header section-header--center">
            <div className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              <span>Frequently Asked Questions</span>
            </div>
            <h2 className="section-title">Pricing &amp; Billing Questions</h2>
            <p className="section-subtitle">
              Everything you need to know about trials, company minimums, annual savings and Enterprise quotes.
            </p>
          </div>

          <div className="pricing-faq-list">
            {PRICING_FAQS.map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div key={item.question} className={`pricing-faq-item ${isOpen ? 'is-open' : ''}`}>
                  <button
                    type="button"
                    className="pricing-faq-trigger"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIndex(isOpen ? -1 : idx)}
                  >
                    <span>{item.question}</span>
                    <ChevronDown size={18} className="pricing-faq-chevron" aria-hidden="true" />
                  </button>
                  {isOpen && (
                    <div className="pricing-faq-answer">
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}
