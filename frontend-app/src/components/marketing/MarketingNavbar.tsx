"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, Menu, Moon, Sun, X } from "lucide-react";
import { trackMarketingEvent } from "@/lib/marketing-analytics";

const NAV_LINKS = [
  { label: "Product", href: "#product" },
  { label: "How it works", href: "#how-it-works" },
  { label: "Who it's for", href: "#who-its-for" },
  { label: "Security", href: "#security" },
  { label: "FAQ", href: "#faq" },
];

const PORTAL_ITEMS = [
  { label: "Employee portal", href: "/login/employee" },
  { label: "HR portal", href: "/login/hr" },
  { label: "Admin portal", href: "/login/admin" },
];

export function MarketingNavbar() {
  const [loginOpen, setLoginOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const isDark =
      document.documentElement.classList.contains("dark") ||
      document.documentElement.getAttribute("data-theme") === "dark";
    setDarkMode(isDark);
  }, []);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setLoginOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setLoginOpen(false);
        setMobileOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  function toggleTheme() {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle("dark", next);
    document.documentElement.setAttribute("data-theme", next ? "dark" : "light");
  }

  return (
    <header
      className="sticky top-0 z-40 border-b backdrop-blur-md"
      style={{
        backgroundColor: "color-mix(in srgb, var(--mkt-bg) 90%, transparent)",
        borderColor: "var(--mkt-border)",
      }}
    >
      <div className="mkt-container flex h-16 items-center justify-between gap-4">
        <Link
          href="/"
          className="mkt-focus inline-flex min-h-[44px] items-center gap-2.5 font-semibold tracking-tight"
          style={{ color: "var(--mkt-ink)" }}
        >
          <span
            aria-hidden="true"
            className="inline-block h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: "var(--mkt-accent)" }}
          />
          <span>HumaveliOS</span>
        </Link>

        <nav aria-label="Primary navigation" className="hidden items-center gap-7 md:flex">
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="mkt-focus inline-flex min-h-[44px] items-center text-[15px] font-medium"
              style={{ color: "var(--mkt-ink-muted)" }}
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
            className="mkt-focus inline-flex h-11 w-11 items-center justify-center rounded-[10px] border"
            style={{
              borderColor: "var(--mkt-border)",
              backgroundColor: "var(--mkt-surface)",
              color: "var(--mkt-ink)",
            }}
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <div ref={menuRef} className="relative">
            <button
              type="button"
              aria-expanded={loginOpen}
              aria-haspopup="menu"
              onClick={() => setLoginOpen((prev) => !prev)}
              className="mkt-focus inline-flex min-h-[44px] items-center gap-1 px-2.5 text-[15px] font-normal"
              style={{ color: "var(--mkt-ink-muted)" }}
            >
              <span>Log in</span>
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            </button>

            {loginOpen && (
              <div role="menu" className="mkt-card absolute right-0 mt-2 w-52 p-1.5">
                {PORTAL_ITEMS.map((portal) => (
                  <Link
                    key={portal.href}
                    href={portal.href}
                    role="menuitem"
                    onClick={() => setLoginOpen(false)}
                    className="mkt-focus flex min-h-[44px] items-center rounded-[10px] px-3 text-sm font-medium"
                    style={{ color: "var(--mkt-ink)" }}
                  >
                    {portal.label}
                  </Link>
                ))}
              </div>
            )}
          </div>

          <a
            href="#demo-request"
            onClick={() => trackMarketingEvent("book_a_demo_click", { location: "navbar" })}
            className="mkt-btn-primary mkt-focus"
          >
            Book a demo
          </a>
        </div>

        <div className="flex items-center gap-2 md:hidden">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
            className="mkt-focus inline-flex h-11 w-11 items-center justify-center rounded-[10px] border"
            style={{
              borderColor: "var(--mkt-border)",
              backgroundColor: "var(--mkt-surface)",
              color: "var(--mkt-ink)",
            }}
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="mkt-focus inline-flex h-11 w-11 items-center justify-center rounded-[10px] border"
            style={{
              borderColor: "var(--mkt-border)",
              backgroundColor: "var(--mkt-surface)",
              color: "var(--mkt-ink)",
            }}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div
          className="border-t md:hidden"
          style={{
            backgroundColor: "var(--mkt-bg)",
            borderColor: "var(--mkt-border)",
          }}
        >
          <div className="mkt-container flex flex-col gap-1 py-4">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="mkt-focus flex min-h-[44px] items-center px-2 text-base font-medium"
                style={{ color: "var(--mkt-ink)" }}
              >
                {item.label}
              </a>
            ))}
            <div className="my-2 border-t pt-2" style={{ borderColor: "var(--mkt-border)" }}>
              <p
                className="px-2 pb-1 text-xs font-semibold uppercase tracking-wider"
                style={{ color: "var(--mkt-ink-muted)" }}
              >
                Log in
              </p>
              {PORTAL_ITEMS.map((portal) => (
                <Link
                  key={portal.href}
                  href={portal.href}
                  onClick={() => setMobileOpen(false)}
                  className="mkt-focus flex min-h-[44px] items-center px-2 text-sm"
                  style={{ color: "var(--mkt-ink-muted)" }}
                >
                  {portal.label}
                </Link>
              ))}
            </div>
            <a
              href="#demo-request"
              onClick={() => {
                setMobileOpen(false);
                trackMarketingEvent("book_a_demo_click", { location: "mobile_menu" });
              }}
              className="mkt-btn-primary mkt-focus mt-2 w-full"
            >
              Book a demo
            </a>
          </div>
        </div>
      )}
    </header>
  );
}