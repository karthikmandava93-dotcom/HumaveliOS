"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Check, ChevronDown, FileSpreadsheet, Lock, Radar, ShieldCheck, Sparkles, Users } from "lucide-react";
import { MARKETING_COPY } from "@/data/marketing-copy";
import { trackMarketingEvent } from "@/lib/marketing-analytics";

const STEP_ICONS = [FileSpreadsheet, Users, Radar] as const;

export function MarketingSections() {
  const [activeRoleId, setActiveRoleId] = useState<string>(MARKETING_COPY.rolesSection.roles[0].id);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [name, setName] = useState("");
  const [workEmail, setWorkEmail] = useState("");
  const [company, setCompany] = useState("");
  const [teamSize, setTeamSize] = useState<string>("26-100");
  const [message, setMessage] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [feedbackMessage, setFeedbackMessage] = useState("");

  const activeRole =
    MARKETING_COPY.rolesSection.roles.find((r) => r.id === activeRoleId) ||
    MARKETING_COPY.rolesSection.roles[0];

  async function handleDemoSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatus("submitting");
    setFeedbackMessage("");
    try {
      const res = await fetch("/api/marketing/demo-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, workEmail, company, teamSize, message, consent, website }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setStatus("error");
        setFeedbackMessage(data?.error || "Could not submit your request.");
        return;
      }
      trackMarketingEvent("demo_form_submit", { teamSize });
      setStatus("success");
      setFeedbackMessage(
        data.configNotice
          ? `Request recorded (${data.id}). Note: ${data.configNotice}`
          : `Request received (${data.id}). Check your inbox for confirmation.`
      );
      setName(""); setWorkEmail(""); setCompany(""); setMessage(""); setConsent(false);
    } catch {
      setStatus("error");
      setFeedbackMessage("Network error while sending your request. Please try again.");
    }
  }

  return (
    <div className="mkt-root">
      <section aria-labelledby="problem-strip-heading" className="border-y py-14 md:py-16" style={{ borderColor: "var(--mkt-border)", backgroundColor: "var(--mkt-surface)" }}>
        <div className="mkt-container">
          <h2 id="problem-strip-heading" className="mkt-heading-balance text-2xl sm:text-3xl">{MARKETING_COPY.problemStrip.heading}</h2>
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {MARKETING_COPY.problemStrip.items.map((item) => (
              <div key={item.title} className="mkt-card p-6">
                <h3 className="text-lg font-semibold">{item.title}</h3>
                <p className="mt-2 text-[17px] leading-[1.6]" style={{ color: "var(--mkt-ink-muted)" }}>{item.fix}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="product" aria-labelledby="product-heading" className="mkt-section">
        <div className="mkt-container">
          <h2 id="product-heading" className="mkt-heading-balance max-w-2xl text-3xl sm:text-4xl">{MARKETING_COPY.productShowcase.heading}</h2>
          <div className="mt-14 space-y-20">
            {MARKETING_COPY.productShowcase.features.map((feat, idx) => {
              const reverse = idx % 2 === 1;
              return (
                <article key={feat.id} className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
                  <div className={reverse ? "lg:col-span-6 lg:order-2" : "lg:col-span-6"}>
                    <span className="inline-block rounded-full px-3 py-1 text-xs font-semibold" style={{ backgroundColor: "var(--mkt-accent-soft)", color: "var(--mkt-accent)" }}>{feat.badge}</span>
                    <h3 className="mkt-heading-balance mt-3 text-2xl sm:text-3xl">{feat.heading}</h3>
                    <ul className="mt-5 space-y-3">
                      {feat.bullets.map((bullet) => (
                        <li key={bullet} className="flex items-start gap-3">
                          <Check className="mt-1 h-4 w-4 shrink-0" style={{ color: "var(--mkt-accent)" }} aria-hidden="true" />
                          <span className="mkt-measure text-[17px] leading-[1.6]" style={{ color: "var(--mkt-ink-muted)" }}>{bullet}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className={reverse ? "lg:col-span-6 lg:order-1" : "lg:col-span-6"}>
                    <figure className="mkt-card overflow-hidden">
                      <div className="flex items-center justify-between border-b px-4 py-2.5 text-xs" style={{ borderColor: "var(--mkt-border)", backgroundColor: "var(--mkt-surface)" }}>
                        <span style={{ color: "var(--mkt-ink-muted)" }}>{feat.caption}</span>
                        <span className="rounded-full px-2.5 py-0.5 font-semibold" style={{ backgroundColor: "var(--mkt-accent-soft)", color: "var(--mkt-accent)" }}>{MARKETING_COPY.brand.sampleBadge}</span>
                      </div>
                      <div className="relative aspect-[16/10] w-full overflow-hidden">
                        <Image src={feat.imageSrc} alt={feat.imageAlt} fill sizes="(max-width: 1024px) 100vw, 576px" className="object-cover object-top" />
                      </div>
                    </figure>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section id="how-it-works" aria-labelledby="how-it-works-heading" className="mkt-section border-y" style={{ borderColor: "var(--mkt-border)", backgroundColor: "var(--mkt-surface)" }}>
        <div className="mkt-container">
          <h2 id="how-it-works-heading" className="mkt-heading-balance max-w-2xl text-3xl sm:text-4xl">{MARKETING_COPY.howItWorks.heading}</h2>
          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            {MARKETING_COPY.howItWorks.steps.map((s, idx) => {
              const Icon = STEP_ICONS[idx % STEP_ICONS.length];
              return (
                <div key={s.step} className="mkt-card flex flex-col justify-between p-6">
                  <div>
                    <div className="flex items-center justify-between text-sm font-semibold">
                      <span style={{ color: "var(--mkt-accent)" }}>Step {s.step}</span>
                      <Icon className="h-4 w-4" style={{ color: "var(--mkt-ink-muted)" }} aria-hidden="true" />
                    </div>
                    <h3 className="mt-3 text-xl font-semibold">{s.title}</h3>
                    <p className="mt-2.5 text-[17px] leading-[1.6]" style={{ color: "var(--mkt-ink-muted)" }}>{s.description}</p>
                  </div>
                  <div className="mt-6 rounded-[10px] border p-3.5 text-xs" style={{ borderColor: "var(--mkt-border)", backgroundColor: "var(--mkt-surface)" }}>
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">{s.snippetLabel}</span>
                      <span style={{ color: "var(--mkt-ink-muted)" }}>{MARKETING_COPY.brand.sampleBadge}</span>
                    </div>
                    <p className="mt-1" style={{ color: "var(--mkt-ink-muted)" }}>{s.snippetDetail}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section id="who-its-for" aria-labelledby="roles-heading" className="mkt-section">
        <div className="mkt-container">
          <div className="max-w-2xl">
            <h2 id="roles-heading" className="mkt-heading-balance text-3xl sm:text-4xl">{MARKETING_COPY.rolesSection.heading}</h2>
            <p className="mt-3 text-[17px] leading-[1.6]" style={{ color: "var(--mkt-ink-muted)" }}>{MARKETING_COPY.rolesSection.subtitle}</p>
          </div>
          <div role="tablist" aria-label="Workspace roles" className="mt-8 flex flex-wrap gap-2">
            {MARKETING_COPY.rolesSection.roles.map((role) => {
              const selected = role.id === activeRole.id;
              return (
                <button key={role.id} type="button" role="tab" aria-selected={selected} onClick={() => setActiveRoleId(role.id)} className="mkt-focus min-h-[44px] rounded-[10px] border px-4 text-sm font-semibold" style={{ borderColor: selected ? "var(--mkt-accent)" : "var(--mkt-border)", backgroundColor: selected ? "var(--mkt-accent)" : "var(--mkt-surface)", color: selected ? "var(--mkt-accent-ink)" : "var(--mkt-ink)" }}>
                  {role.label}
                </button>
              );
            })}
          </div>
          <div role="tabpanel" aria-label={`${activeRole.label} role permissions`} className="mkt-card mt-6 grid grid-cols-1 items-center gap-8 p-6 md:p-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <h3 className="text-2xl font-semibold">{activeRole.label}</h3>
              <p className="mt-2 text-[17px] leading-[1.6]" style={{ color: "var(--mkt-ink-muted)" }}>{activeRole.summary}</p>
              <ul className="mt-5 space-y-2.5">
                {activeRole.capabilities.map((cap) => (
                  <li key={cap} className="flex items-start gap-2.5">
                    <Check className="mt-1 h-4 w-4 shrink-0" style={{ color: "var(--mkt-accent)" }} aria-hidden="true" />
                    <span className="text-[17px]" style={{ color: "var(--mkt-ink-muted)" }}>{cap}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="lg:col-span-5">
              <div className="rounded-[12px] border p-5" style={{ borderColor: "var(--mkt-border)", backgroundColor: "var(--mkt-surface)" }}>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold">Role scope preview</span>
                  <span style={{ color: "var(--mkt-ink-muted)" }}>{MARKETING_COPY.brand.sampleBadge}</span>
                </div>
                <p className="mt-3 text-sm font-medium">{activeRole.previewLabel}</p>
                <p className="mt-1.5 text-xs" style={{ color: "var(--mkt-ink-muted)" }}>Access boundaries align with {activeRole.label} permissions in HumaveliOS.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="security" aria-labelledby="security-heading" className="mkt-section border-y" style={{ borderColor: "var(--mkt-border)", backgroundColor: "var(--mkt-surface)" }}>
        <div className="mkt-container">
          <h2 id="security-heading" className="mkt-heading-balance max-w-2xl text-3xl sm:text-4xl">{MARKETING_COPY.security.heading}</h2>
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {MARKETING_COPY.security.points.map((pt, idx) => {
              const Icon = idx === 0 ? ShieldCheck : idx === 1 ? Lock : Sparkles;
              return (
                <div key={pt} className="mkt-card p-6">
                  <Icon className="h-5 w-5" style={{ color: "var(--mkt-accent)" }} aria-hidden="true" />
                  <p className="mt-3 text-[17px] leading-[1.6]" style={{ color: "var(--mkt-ink-muted)" }}>{pt}</p>
                </div>
              );
            })}
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 text-sm" style={{ color: "var(--mkt-ink-muted)" }}>
            <p className="max-w-3xl">{MARKETING_COPY.security.note}</p>
            <div className="flex items-center gap-4 font-medium">
              <Link href="/privacy" className="mkt-focus underline underline-offset-4">Privacy Policy</Link>
              <Link href="/terms" className="mkt-focus underline underline-offset-4">Terms of Service</Link>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="proof-heading" className="mkt-section">
        <div className="mkt-container">
          <div className="mkt-card p-8 md:p-10">
            <span className="inline-block rounded-full px-3 py-1 text-xs font-semibold" style={{ backgroundColor: "var(--mkt-accent-soft)", color: "var(--mkt-accent)" }}>Early access program</span>
            <h2 id="proof-heading" className="mkt-heading-balance mt-3 text-2xl sm:text-3xl">{MARKETING_COPY.proof.heading}</h2>
            <p className="mkt-measure mt-3 text-[17px] leading-[1.6]" style={{ color: "var(--mkt-ink-muted)" }}>{MARKETING_COPY.proof.description}</p>
            <ul className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
              {MARKETING_COPY.proof.pilotPerks.map((perk) => (
                <li key={perk} className="rounded-[12px] border p-4 text-sm leading-relaxed" style={{ borderColor: "var(--mkt-border)", backgroundColor: "var(--mkt-surface)", color: "var(--mkt-ink-muted)" }}>{perk}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section aria-labelledby="pricing-heading" className="border-y py-14 md:py-16" style={{ borderColor: "var(--mkt-border)", backgroundColor: "var(--mkt-surface)" }}>
        <div className="mkt-container flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div>
            <h2 id="pricing-heading" className="mkt-heading-balance text-2xl sm:text-3xl">{MARKETING_COPY.pricing.heading}</h2>
            <p className="mkt-measure mt-2 text-[17px] leading-[1.6]" style={{ color: "var(--mkt-ink-muted)" }}>{MARKETING_COPY.pricing.description}</p>
          </div>
          <a href="#demo-request" onClick={() => trackMarketingEvent("book_a_demo_click", { location: "pricing" })} className="mkt-btn-primary mkt-focus shrink-0">{MARKETING_COPY.pricing.cta}</a>
        </div>
      </section>

      <section id="faq" aria-labelledby="faq-heading" className="mkt-section">
        <div className="mkt-container max-w-3xl">
          <h2 id="faq-heading" className="mkt-heading-balance text-3xl sm:text-4xl">{MARKETING_COPY.faq.heading}</h2>
          <div className="mt-8 divide-y rounded-[16px] border" style={{ borderColor: "var(--mkt-border)" }}>
            {MARKETING_COPY.faq.items.map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div key={item.question} className="p-5">
                  <button type="button" aria-expanded={isOpen} onClick={() => setOpenFaqIndex(isOpen ? null : idx)} className="mkt-focus flex min-h-[44px] w-full items-center justify-between gap-4 text-left text-base font-semibold">
                    <span>{item.question}</span>
                    <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                  </button>
                  {isOpen && <p className="mt-3 pr-6 text-[17px] leading-[1.6]" style={{ color: "var(--mkt-ink-muted)" }}>{item.answer}</p>}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section id="demo-request" aria-labelledby="demo-heading" className="mkt-section border-t" style={{ borderColor: "var(--mkt-border)", backgroundColor: "var(--mkt-surface)" }}>
        <div className="mkt-container grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <h2 id="demo-heading" className="mkt-heading-balance text-3xl sm:text-4xl">{MARKETING_COPY.demoForm.heading}</h2>
            <p className="mt-4 text-[17px] leading-[1.6]" style={{ color: "var(--mkt-ink-muted)" }}>{MARKETING_COPY.demoForm.subheading}</p>
            <p className="mt-4 text-sm" style={{ color: "var(--mkt-ink-muted)" }}>
              Direct contact placeholder:{" "}
              <a href={`mailto:${MARKETING_COPY.brand.contactEmailPlaceholder}`} className="mkt-focus underline underline-offset-4">{MARKETING_COPY.brand.contactEmailPlaceholder}</a>
            </p>
          </div>
          <div className="lg:col-span-7">
            <form onSubmit={handleDemoSubmit} className="mkt-card space-y-5 p-6 sm:p-8" noValidate>
              <div className="hidden" aria-hidden="true">
                <label htmlFor="mkt-website">Website</label>
                <input id="mkt-website" name="website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
              </div>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="demo-name" className="block text-sm font-medium">Full name *</label>
                  <input id="demo-name" name="name" type="text" required value={name} onChange={(e) => setName(e.target.value)} className="mkt-focus mt-1.5 min-h-[44px] w-full rounded-[10px] border px-3.5 text-base" style={{ borderColor: "var(--mkt-border)", backgroundColor: "var(--mkt-bg)" }} />
                </div>
                <div>
                  <label htmlFor="demo-email" className="block text-sm font-medium">Work email *</label>
                  <input id="demo-email" name="workEmail" type="email" required value={workEmail} onChange={(e) => setWorkEmail(e.target.value)} className="mkt-focus mt-1.5 min-h-[44px] w-full rounded-[10px] border px-3.5 text-base" style={{ borderColor: "var(--mkt-border)", backgroundColor: "var(--mkt-bg)" }} />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="demo-company" className="block text-sm font-medium">Company *</label>
                  <input id="demo-company" name="company" type="text" required value={company} onChange={(e) => setCompany(e.target.value)} className="mkt-focus mt-1.5 min-h-[44px] w-full rounded-[10px] border px-3.5 text-base" style={{ borderColor: "var(--mkt-border)", backgroundColor: "var(--mkt-bg)" }} />
                </div>
                <div>
                  <label htmlFor="demo-size" className="block text-sm font-medium">Team size</label>
                  <select id="demo-size" name="teamSize" value={teamSize} onChange={(e) => setTeamSize(e.target.value)} className="mkt-focus mt-1.5 min-h-[44px] w-full rounded-[10px] border px-3.5 text-base" style={{ borderColor: "var(--mkt-border)", backgroundColor: "var(--mkt-bg)" }}>
                    <option value="1-25">1-25</option>
                    <option value="26-100">26-100</option>
                    <option value="101-250">101-250</option>
                    <option value="251-1000">251-1000</option>
                    <option value="1000+">1000+</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="demo-message" className="block text-sm font-medium">Optional note</label>
                <textarea id="demo-message" name="message" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Share what you want to focus on (e.g., Friction Radar, onboarding plans, hiring pipeline)." className="mkt-focus mt-1.5 w-full rounded-[10px] border p-3.5 text-base" style={{ borderColor: "var(--mkt-border)", backgroundColor: "var(--mkt-bg)" }} />
              </div>
              <label className="flex cursor-pointer items-start gap-3 text-sm">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mkt-focus mt-1 h-4 w-4 shrink-0" />
                <span style={{ color: "var(--mkt-ink-muted)" }}>{MARKETING_COPY.demoForm.consentText}</span>
              </label>
              {status !== "idle" && feedbackMessage && (
                <div role="status" className="rounded-[10px] border px-4 py-3 text-sm" style={{ borderColor: status === "error" ? "#dc2626" : "var(--mkt-accent)", backgroundColor: "var(--mkt-surface)" }}>
                  {feedbackMessage}
                </div>
              )}
              <button type="submit" disabled={status === "submitting"} className="mkt-btn-primary mkt-focus w-full sm:w-auto">
                {status === "submitting" ? "Sending request..." : MARKETING_COPY.demoForm.submitLabel}
              </button>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}