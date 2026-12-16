const prefetched = new Set();

const ROUTE_IMPORTERS = {
  '/app': () => import('../pages/app/OverviewPage'),
  '/app/friction-radar': () => import('../pages/app/FrictionRadarAppPage'),
  '/app/employees': () => import('../pages/app/EmployeesPage'),
  '/app/onboarding': () => import('../pages/app/OnboardingPage'),
  '/app/recruitment': () => import('../pages/app/RecruitmentPage'),
  '/app/goals': () => import('../pages/app/GoalsPage'),
  '/app/analytics': () => import('../pages/app/AnalyticsPage'),
  '/app/admin': () => import('../pages/app/AdminPage'),
  '/app/settings': () => import('../pages/app/SettingsPage'),
  '/pricing': () => import('../pages/public/PricingPage'),
  '/login': () => import('../pages/auth/LoginPage'),
};

export function prefetchRoute(path) {
  const importer = ROUTE_IMPORTERS[path];
  if (!importer || prefetched.has(path)) return;
  prefetched.add(path);
  importer().catch(() => {
    prefetched.delete(path);
  });
}
