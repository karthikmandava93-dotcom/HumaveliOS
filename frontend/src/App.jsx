import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom';
import { ThemeProvider } from './lib/theme';
import { AuthProvider } from './lib/auth';
import { MarketingLayout } from './components/marketing/MarketingLayout';
import { HomePage } from './pages/public/HomePage';
import { PlatformPage } from './pages/public/PlatformPage';
import { FrictionRadarPage } from './pages/public/FrictionRadarPage';
import { SolutionsPage } from './pages/public/SolutionsPage';
import { AboutPage } from './pages/public/AboutPage';
import { DemoPage } from './pages/public/DemoPage';
import { PrivacyPage, SecurityPage, TermsPage } from './pages/public/LegalPages';
import { LoginPage } from './pages/auth/LoginPage';


import './styles/upcoming-capabilities.css';
import './styles/flagship.css';








import { WhatsAppContactWidget } from './components/brand/WhatsAppContactWidget';


const AppShell = lazy(() => import('./pages/app/AppShell').then(module => ({ default: module.AppShell })));
const PricingPage = lazy(() => import('./pages/public/PricingPage').then(module => ({ default: module.PricingPage })));
const OverviewPage = lazy(() => import('./pages/app/OverviewPage').then(module => ({ default: module.OverviewPage })));
const FrictionRadarAppPage = lazy(() => import('./pages/app/FrictionRadarAppPage').then(module => ({ default: module.FrictionRadarAppPage })));
const ActionCentrePage = lazy(() => import('./pages/app/ActionCentrePage').then(module => ({ default: module.ActionCentrePage })));
const ImpactPage = lazy(() => import('./pages/app/ImpactPage').then(module => ({ default: module.ImpactPage })));
const EmployeesPage = lazy(() => import('./pages/app/EmployeesPage').then(module => ({ default: module.EmployeesPage })));
const OnboardingPage = lazy(() => import('./pages/app/OnboardingPage').then(module => ({ default: module.OnboardingPage })));
const RecruitmentPage = lazy(() => import('./pages/app/RecruitmentPage').then(module => ({ default: module.RecruitmentPage })));
const GoalsPage = lazy(() => import('./pages/app/GoalsPage').then(module => ({ default: module.GoalsPage })));
const PayrollPage = lazy(() => import('./pages/app/PayrollPage').then(module => ({ default: module.PayrollPage })));
const PulseSurveysPage = lazy(() => import('./pages/app/PulseSurveysPage').then(module => ({ default: module.PulseSurveysPage })));
const CompliancePoliciesPage = lazy(() => import('./pages/app/CompliancePoliciesPage').then(module => ({ default: module.CompliancePoliciesPage })));
const AttendanceLeavePage = lazy(() => import('./pages/app/AttendanceLeavePage').then(module => ({ default: module.AttendanceLeavePage })));
const HROperationsPage = lazy(() => import('./pages/app/HROperationsPage').then(module => ({ default: module.HROperationsPage })));
const AnalyticsPage = lazy(() => import('./pages/app/AnalyticsPage').then(module => ({ default: module.AnalyticsPage })));
const AdminPage = lazy(() => import('./pages/app/AdminPage').then(module => ({ default: module.AdminPage })));

function WorkspaceRoute({ Page }) {
  return <Suspense fallback={<div className="workspace-loading" role="status" aria-live="polite"><p>Loading workspace module...</p><div className="workspace-skeleton" aria-hidden="true" /></div>}><Page /></Suspense>;
}

function ScrollManager() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView();
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);

  return null;
}

function NotFoundPage() {
  return (
    <section className="section-band">
      <div className="container-narrow" style={{ textAlign: 'center', display: 'grid', gap: '1rem', justifyItems: 'center' }}>
        <span className="eyebrow">404</span>
        <h1 className="section-title">Page not found</h1>
        <p style={{ color: 'var(--text-secondary)' }}>
          The page you requested does not exist or has moved.
        </p>
        <Link to="/" className="btn btn-primary">
          Return to Homepage
        </Link>
      </div>
    </section>
  );
}

function PublicContactWidget() {
  const { pathname } = useLocation();
  return /^\/app(?:\/|$)/i.test(pathname) ? null : <WhatsAppContactWidget />;
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <ScrollManager />
          <Routes>
            {/* Public Marketing Website */}
            <Route element={<MarketingLayout />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/platform" element={<PlatformPage />} />
              <Route path="/friction-radar" element={<FrictionRadarPage />} />
              <Route path="/solutions" element={<SolutionsPage />} />
              <Route path="/pricing" element={<Suspense fallback={<div role="status">Loading pricing…</div>}><PricingPage /></Suspense>} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/demo" element={<DemoPage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/security" element={<SecurityPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>

            {/* Authentication */}
            <Route path="/login" element={<LoginPage />} />

            {/* Authenticated Workspace */}
            <Route path="/app" element={<WorkspaceRoute Page={AppShell} />}>
              <Route index element={<WorkspaceRoute Page={OverviewPage} />} />
              <Route path="friction-radar" element={<WorkspaceRoute Page={FrictionRadarAppPage} />} />
              <Route path="action-centre" element={<WorkspaceRoute Page={ActionCentrePage} />} />
              <Route path="impact" element={<WorkspaceRoute Page={ImpactPage} />} />
              <Route path="employees" element={<WorkspaceRoute Page={EmployeesPage} />} />
              <Route path="onboarding" element={<WorkspaceRoute Page={OnboardingPage} />} />
              <Route path="recruitment" element={<WorkspaceRoute Page={RecruitmentPage} />} />
              <Route path="goals" element={<WorkspaceRoute Page={GoalsPage} />} />
              <Route path="payroll" element={<WorkspaceRoute Page={PayrollPage} />} />
              <Route path="attendance-leave" element={<WorkspaceRoute Page={AttendanceLeavePage} />} />
              <Route path="compliance" element={<WorkspaceRoute Page={CompliancePoliciesPage} />} />
              <Route path="pulse" element={<WorkspaceRoute Page={PulseSurveysPage} />} />
              <Route path="hr-operations" element={<WorkspaceRoute Page={HROperationsPage} />} />
              <Route path="analytics" element={<WorkspaceRoute Page={AnalyticsPage} />} />
              <Route path="admin" element={<WorkspaceRoute Page={AdminPage} />} />
            </Route>
          </Routes>
          <PublicContactWidget />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
