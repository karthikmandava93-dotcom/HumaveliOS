import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom';
import { ThemeProvider } from './lib/theme';
import { AuthProvider } from './lib/auth';
import { MarketingLayout } from './components/marketing/MarketingLayout';
import { HomePage } from './pages/public/HomePage';
import { WorkspaceSkeleton } from './components/workspace/Skeleton';
import { WhatsAppContactWidget } from './components/brand/WhatsAppContactWidget';

const PlatformPage = lazy(() => import('./pages/public/PlatformPage').then((m) => ({ default: m.PlatformPage })));
const FrictionRadarPage = lazy(() => import('./pages/public/FrictionRadarPage').then((m) => ({ default: m.FrictionRadarPage })));
const SolutionsPage = lazy(() => import('./pages/public/SolutionsPage').then((m) => ({ default: m.SolutionsPage })));
const PricingPage = lazy(() => import('./pages/public/PricingPage').then((m) => ({ default: m.PricingPage })));
const AboutPage = lazy(() => import('./pages/public/AboutPage').then((m) => ({ default: m.AboutPage })));
const DemoPage = lazy(() => import('./pages/public/DemoPage').then((m) => ({ default: m.DemoPage })));
const PrivacyPage = lazy(() => import('./pages/public/LegalPages').then((m) => ({ default: m.PrivacyPage })));
const TermsPage = lazy(() => import('./pages/public/LegalPages').then((m) => ({ default: m.TermsPage })));
const SecurityPage = lazy(() => import('./pages/public/LegalPages').then((m) => ({ default: m.SecurityPage })));
const LoginPage = lazy(() => import('./pages/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const AppShell = lazy(() => import('./pages/app/AppShell').then((m) => ({ default: m.AppShell })));
const OverviewPage = lazy(() => import('./pages/app/OverviewPage').then((m) => ({ default: m.OverviewPage })));
const FrictionRadarAppPage = lazy(() => import('./pages/app/FrictionRadarAppPage').then((m) => ({ default: m.FrictionRadarAppPage })));
const EmployeesPage = lazy(() => import('./pages/app/EmployeesPage').then((m) => ({ default: m.EmployeesPage })));
const OnboardingPage = lazy(() => import('./pages/app/OnboardingPage').then((m) => ({ default: m.OnboardingPage })));
const RecruitmentPage = lazy(() => import('./pages/app/RecruitmentPage').then((m) => ({ default: m.RecruitmentPage })));
const GoalsPage = lazy(() => import('./pages/app/GoalsPage').then((m) => ({ default: m.GoalsPage })));
const AnalyticsPage = lazy(() => import('./pages/app/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));
const AdminPage = lazy(() => import('./pages/app/AdminPage').then((m) => ({ default: m.AdminPage })));
const SettingsPage = lazy(() => import('./pages/app/SettingsPage').then((m) => ({ default: m.SettingsPage })));

function PublicRouteFallback() {
  return (
    <section className="section-band">
      <div className="container-narrow" style={{ padding: '3rem 1.5rem' }}>
        <WorkspaceSkeleton />
      </div>
    </section>
  );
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

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <ScrollManager />
          <Suspense fallback={<PublicRouteFallback />}>
            <Routes>
              {/* Public Marketing Website */}
              <Route element={<MarketingLayout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/platform" element={<PlatformPage />} />
                <Route path="/friction-radar" element={<FrictionRadarPage />} />
                <Route path="/solutions" element={<SolutionsPage />} />
                <Route path="/pricing" element={<PricingPage />} />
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
              <Route path="/app" element={<AppShell />}>
                <Route index element={<OverviewPage />} />
                <Route path="friction-radar" element={<FrictionRadarAppPage />} />
                <Route path="employees" element={<EmployeesPage />} />
                <Route path="onboarding" element={<OnboardingPage />} />
                <Route path="recruitment" element={<RecruitmentPage />} />
                <Route path="goals" element={<GoalsPage />} />
                <Route path="analytics" element={<AnalyticsPage />} />
                <Route path="admin" element={<AdminPage />} />
                <Route path="settings" element={<SettingsPage />} />
              </Route>
            </Routes>
          </Suspense>
          <WhatsAppContactWidget />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
