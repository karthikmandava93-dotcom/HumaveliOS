import { useEffect } from 'react';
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
import { AppShell } from './pages/app/AppShell';
import { OverviewPage } from './pages/app/OverviewPage';
import { FrictionRadarAppPage } from './pages/app/FrictionRadarAppPage';
import { EmployeesPage } from './pages/app/EmployeesPage';
import { OnboardingPage } from './pages/app/OnboardingPage';
import { RecruitmentPage } from './pages/app/RecruitmentPage';
import { GoalsPage } from './pages/app/GoalsPage';
import { AnalyticsPage } from './pages/app/AnalyticsPage';
import { AdminPage } from './pages/app/AdminPage';
import { ProfilePage } from './pages/app/ProfilePage';
import { SettingsPage } from './pages/app/SettingsPage';
import { IntegrationsPage } from './pages/app/IntegrationsPage';
import { ReportsPage } from './pages/app/ReportsPage';
import { WhatsAppContactWidget } from './components/brand/WhatsAppContactWidget';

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
          <Routes>
            {/* Public Marketing Website */}
            <Route element={<MarketingLayout />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/platform" element={<PlatformPage />} />
              <Route path="/friction-radar" element={<FrictionRadarPage />} />
              <Route path="/solutions" element={<SolutionsPage />} />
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
              <Route path="profile" element={<ProfilePage />} />
              <Route path="profile/edit" element={<ProfilePage editMode />} />
              <Route path="profile/users/:userId" element={<ProfilePage />} />
              <Route path="profile/employees/:employeeId" element={<ProfilePage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="integrations" element={<IntegrationsPage />} />
              <Route path="reports" element={<ReportsPage />} />
            </Route>
          </Routes>
          <WhatsAppContactWidget />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
