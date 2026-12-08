# Marketing Landing Page Changelog (/)

- Added light-first and dark-mode marketing theme tokens (`src/styles/marketing-theme.css`) with 8px grid, 1200px container, 96px desktop / 64px mobile section spacing, and `prefers-reduced-motion` support.
- Added `MarketingNavbar` (`src/components/marketing/MarketingNavbar.tsx`) with section links, Employee/HR/Admin portal login menu, theme toggle, and single primary `Book a demo` CTA.
- Added `MarketingHero` (`src/components/marketing/MarketingHero.tsx`) with split layout, outcome-focused headline, `Book a demo` and `See how it works` CTAs, reassurance copy, and a `Sample data` browser preview frame.
- Added `MarketingSections` (`src/components/marketing/MarketingSections.tsx`) covering the problem strip, 4-module showcase (Friction Radar first, Employees 360, Recruitment & ATS, AI Onboarding), 3-step How it works, Roles tabs, Security & privacy, Early access program proof block, Pricing teaser, 6-item FAQ accordion, and demo request form.
- Added `MARKETING_COPY` (`src/data/marketing-copy.ts`), privacy-friendly analytics helper (`src/lib/marketing-analytics.ts`), validated demo endpoint with honeypot protection (`src/app/api/marketing/demo-request/route.ts`), and `/` metadata + JSON-LD (`src/app/page.tsx`).
- Kept `/login`, `/privacy`, `/terms`, authenticated routes, backend API routes, auth logic, and database untouched.