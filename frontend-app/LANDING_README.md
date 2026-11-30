# HumaveliOS Landing Page & Workspace Routing

## Routes
- `/` — Server-rendered public marketing landing page (crawlers and logged-out visitors see full HTML immediately with no session-check flash).
- `/app` — Authenticated HumaveliOS HR operations workspace.
- `/login` — Sign-in and account recovery page (sets `humavelios_session` cookie + `peopleos_access_token` and redirects to `/app`).
- `/privacy` & `/terms` — Legal policy pages.
- `/opengraph-image`, `/sitemap.xml`, `/robots.txt` — Generated automatically by Next.js App Router.

## Environment Variables (`frontend-app/.env.local` & Vercel)
- `NEXT_PUBLIC_API_URL` — Backend API base URL (default: `https://peopleos-7c5b.onrender.com`).
- `NEXT_PUBLIC_SITE_URL` — Canonical public URL for metadata, `sitemap.xml`, and `robots.txt` (default: `https://www.humavelios.cv`).
- `NEXT_PUBLIC_DEMO_URL` — Booking link or `mailto:` URL used by the **Book a demo** buttons (default: `mailto:founders@humavelios.cv?subject=HumaveliOS%20Demo%20Request`).

## Placeholders to Replace Before Launch
1. **Demo Booking Link:** Set `NEXT_PUBLIC_DEMO_URL` to your Calendly / Cal.com scheduling link.
2. **Contact Emails:** Replace `founders@humavelios.cv`, `privacy@humavelios.cv`, and `legal@humavelios.cv` in `src/app/page.tsx`, `src/app/privacy/page.tsx`, and `src/app/terms/page.tsx` with your monitored inboxes.
3. **Sample Metrics in Hero Mockup:** Update the illustrative numbers (`142` Active Workforce, `96.4%` Retention Rate) in `src/app/page.tsx` or swap in a static `next/image` capture if desired.
