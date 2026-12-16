export const MONTHLY_COMPANY_MINIMUM = 999;
export const ANNUAL_SAVINGS_PERCENT = 20;
export const FREE_TRIAL_DAYS = 30;

export const PRICING_PLANS = [
  {
    id: 'starter',
    name: 'Starter',
    description: 'Essential HR tools to organize and manage your workforce.',
    monthlyPerEmployee: 49,
    annualPerEmployee: 470.4,
    popular: false,
    isCustom: false,
    ctaLabel: 'Request Free Trial',
    ctaTo: '/demo',
    features: [
      'Employee 360',
      'HR Dashboard',
      'Attendance and Leave Management',
      'Employee Onboarding',
      'Basic Recruitment Tracking',
      'Core Policy Management',
      'Basic Friction Radar Alerts',
    ],
  },
  {
    id: 'growth',
    name: 'Growth',
    badge: 'RECOMMENDED',
    description: 'Advanced HR capabilities for growing organizations.',
    monthlyPerEmployee: 99,
    annualPerEmployee: 950.4,
    popular: true,
    isCustom: false,
    ctaLabel: 'Request Free Trial',
    ctaTo: '/demo',
    features: [
      'Everything in Starter',
      'Full Applicant Tracking',
      'Payroll Management',
      'Performance Goals',
      'Employee Reviews',
      'Pulse Surveys',
      'POSH Compliance Tools',
      'Basic HR Automation',
      'Full Friction Radar',
    ],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    description: 'Advanced workforce intelligence and tailored solutions for larger organizations.',
    monthlyPerEmployee: null,
    annualPerEmployee: null,
    customPriceLabel: 'Custom Quote',
    customSubtext: "Tailored pricing based on your organization's requirements.",
    popular: false,
    isCustom: true,
    ctaLabel: 'Request Enterprise Demo',
    ctaTo: '/demo',
    features: [
      'Everything in Growth',
      'Advanced Friction Radar',
      'Business Impact Analytics',
      'Custom Integrations',
      'Dedicated Account Manager',
      'Custom Scope and Pricing',
    ],
  },
];

export const COMPARISON_FEATURES = [
  { name: 'Employee 360', starter: true, growth: true, enterprise: true },
  { name: 'HR Dashboard', starter: true, growth: true, enterprise: true },
  { name: 'Attendance and Leave', starter: true, growth: true, enterprise: true },
  { name: 'Onboarding', starter: true, growth: true, enterprise: true },
  { name: 'Core Policy Management', starter: true, growth: true, enterprise: true },
  { name: 'Basic Recruitment Tracking', starter: true, growth: true, enterprise: true },
  { name: 'Full Applicant Tracking', starter: false, growth: true, enterprise: true },
  { name: 'Payroll', starter: false, growth: true, enterprise: true },
  { name: 'Performance Goals', starter: false, growth: true, enterprise: true },
  { name: 'Employee Reviews', starter: false, growth: true, enterprise: true },
  { name: 'Pulse Surveys', starter: false, growth: true, enterprise: true },
  { name: 'POSH Compliance', starter: false, growth: true, enterprise: true },
  { name: 'Basic HR Automation', starter: false, growth: true, enterprise: true },
  { name: 'Basic Friction Radar', starter: true, growth: true, enterprise: true },
  { name: 'Full Friction Radar', starter: false, growth: true, enterprise: true },
  { name: 'Advanced Friction Radar', starter: false, growth: false, enterprise: true },
  { name: 'Business Impact Analytics', starter: false, growth: false, enterprise: true },
  { name: 'Custom Integrations', starter: false, growth: false, enterprise: true },
  { name: 'Dedicated Account Manager', starter: false, growth: false, enterprise: true },
];

export const PRICING_FAQS = [
  {
    question: 'What is HumaveliOS pricing based on?',
    answer: 'Starter and Growth subscriptions are priced per employee.',
  },
  {
    question: 'Does HumaveliOS offer a free trial?',
    answer: 'Yes. A 30-day trial is proposed before paid billing begins, subject to agreed onboarding and feature availability.',
  },
  {
    question: 'What is the minimum monthly subscription?',
    answer: 'Starter and Growth have a minimum monthly subscription of ₹999 per company.',
  },
  {
    question: 'Can I save money with annual billing?',
    answer: 'Yes. Annual billing offers 20% savings compared with paying monthly for 12 months, with payment made upfront.',
  },
  {
    question: 'What is included in the Enterprise plan?',
    answer:
      'The proposed Enterprise plan includes Growth capabilities, advanced Friction Radar and business impact analytics, with integrations and account management by agreement.',
  },
  {
    question: 'Can I get customized Enterprise pricing?',
    answer: 'Yes. Enterprise pricing and minimum charges are determined through a custom quotation.',
  },
  {
    question: 'How can I request a demo?',
    answer: 'Use the Request a Demo option to contact the HumaveliOS team.',
  },
];

export function formatInr(value, { forceTwoDecimals = false } = {}) {
  const num = Number(value) || 0;
  const hasDecimals = forceTwoDecimals || Math.abs(num - Math.round(num)) > 0.001;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(num);
}

export function calculateSubscriptionEstimate({
  planId = 'growth',
  billingPeriod = 'monthly',
  employeeCount = 50,
}) {
  const plan = PRICING_PLANS.find((p) => p.id === planId && !p.isCustom) || PRICING_PLANS[1];
  const count = Math.max(1, Math.min(100000, Math.floor(Number(employeeCount) || 1)));

  const monthlyUnit = plan.monthlyPerEmployee;
  const annualUnit = plan.annualPerEmployee;

  const rawMonthlyTotal = Number((count * monthlyUnit).toFixed(2));
  const monthlyWithMinimum = Math.max(rawMonthlyTotal, MONTHLY_COMPANY_MINIMUM);
  const minimumApplied = rawMonthlyTotal < MONTHLY_COMPANY_MINIMUM;

  const annualUpfrontTotal = Number((monthlyWithMinimum * 12 * 0.8).toFixed(2));
  const twelveMonthlyPaymentsRaw = Number((monthlyWithMinimum * 12).toFixed(2));
  const annualSavings = Number(Math.max(0, twelveMonthlyPaymentsRaw - annualUpfrontTotal).toFixed(2));

  const estimatedAmount = billingPeriod === 'annual' ? annualUpfrontTotal : monthlyWithMinimum;
  const unitPrice = billingPeriod === 'annual' ? annualUnit : monthlyUnit;

  return {
    plan,
    employeeCount: count,
    billingPeriod,
    unitPrice,
    rawMonthlyTotal,
    estimatedAmount,
    minimumApplied,
    annualUpfrontTotal,
    annualSavings,
  };
}

export function featureAvailability(name) {
  if (/attendance|policy management/i.test(name)) return 'Under development';
  if (/reviews|pulse surveys|posh compliance/i.test(name)) return 'Planned development';
  if (/custom integrations|dedicated account manager|custom scope/i.test(name)) return 'By agreement';
  if (/advanced friction radar/i.test(name)) return 'Scope by agreement';
  return null;
}
