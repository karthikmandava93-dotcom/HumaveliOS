import React from "react";
import Link from "next/link";
import { MARKETING_COPY } from "@/data/marketing-copy";

export function MarketingFooter() {
  return (
    <footer
      className="border-t py-14"
      style={{
        borderColor: "var(--mkt-border)",
        backgroundColor: "var(--mkt-surface)",
      }}
    >
      <div className="mkt-container flex flex-col justify-between gap-10 md:flex-row md:items-start">
        <div className="space-y-3">
          <div className="flex items-center gap-2 font-semibold">
            <span
              aria-hidden="true"
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: "var(--mkt-accent)" }}
            />
            <span>{MARKETING_COPY.brand.name}</span>
          </div>
          <p className="max-w-sm text-sm leading-relaxed" style={{ color: "var(--mkt-ink-muted)" }}>
            HR operations workspace for growing teams—employees, hiring, onboarding, goals, and Friction Radar signals.
          </p>
          <p className="text-sm" style={{ color: "var(--mkt-ink-muted)" }}>
            Contact:{" "}
            <a
              href={`mailto:${MARKETING_COPY.brand.contactEmailPlaceholder}`}
              className="mkt-focus underline underline-offset-4"
            >
              {MARKETING_COPY.brand.contactEmailPlaceholder}
            </a>{" "}
            <span>(confirm domain mailbox)</span>
          </p>
        </div>

        <div className="grid grid-cols-2 gap-8 text-sm sm:grid-cols-3">
          <div className="space-y-2.5">
            <p className="font-semibold">Product</p>
            <ul className="space-y-2" style={{ color: "var(--mkt-ink-muted)" }}>
              <li>
                <a href="#product" className="mkt-focus hover:underline">
                  Product
                </a>
              </li>
              <li>
                <a href="#how-it-works" className="mkt-focus hover:underline">
                  How it works
                </a>
              </li>
              <li>
                <a href="#who-its-for" className="mkt-focus hover:underline">
                  Who it&apos;s for
                </a>
              </li>
              <li>
                <a href="#faq" className="mkt-focus hover:underline">
                  FAQ
                </a>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <p className="font-semibold">Legal &amp; Access</p>
            <ul className="space-y-2" style={{ color: "var(--mkt-ink-muted)" }}>
              <li>
                <Link href="/privacy" className="mkt-focus hover:underline">
                  Privacy
                </Link>
              </li>
              <li>
                <Link href="/terms" className="mkt-focus hover:underline">
                  Terms
                </Link>
              </li>
              <li>
                <Link href="/login" className="mkt-focus hover:underline">
                  Workspace sign in
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <p className="font-semibold">Connect</p>
            <ul className="space-y-2" style={{ color: "var(--mkt-ink-muted)" }}>
              <li>
                <a href="#demo-request" className="mkt-focus hover:underline">
                  Book a demo
                </a>
              </li>
              <li>
                <a href="#security" className="mkt-focus hover:underline">
                  Security
                </a>
              </li>
            </ul>
          </div>
        </div>
      </div>

      <div
        className="mkt-container mt-10 flex flex-col justify-between gap-4 border-t pt-6 text-xs sm:flex-row"
        style={{
          borderColor: "var(--mkt-border)",
          color: "var(--mkt-ink-muted)",
        }}
      >
        <p>© 2026 HumaveliOS. All rights reserved.</p>
        <p>Sample data labels apply to all marketing previews until live data is connected.</p>
      </div>
    </footer>
  );
}