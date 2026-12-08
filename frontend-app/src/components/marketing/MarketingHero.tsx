"use client";

import React from "react";
import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { MARKETING_COPY } from "@/data/marketing-copy";
import { trackMarketingEvent } from "@/lib/marketing-analytics";

export function MarketingHero() {
  return (
    <section
      aria-labelledby="hero-heading"
      className="py-12 md:py-16 lg:min-h-[calc(100vh-4rem)] lg:flex lg:items-center"
    >
      <div className="mkt-container grid w-full grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
        <div className="lg:col-span-6">
          <h1
            id="hero-heading"
            className="mkt-heading-balance text-[36px] leading-[1.12] sm:text-[44px] lg:text-[48px]"
          >
            {MARKETING_COPY.hero.activeHeadline}
          </h1>

          <p
            className="mkt-measure mt-5 text-[17px] leading-[1.6] sm:text-[18px]"
            style={{ color: "var(--mkt-ink-muted)" }}
          >
            {MARKETING_COPY.hero.subheadline}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3.5">
            <a
              href="#demo-request"
              onClick={() => trackMarketingEvent("book_a_demo_click", { location: "hero" })}
              className="mkt-btn-primary mkt-focus gap-2"
            >
              <span>{MARKETING_COPY.hero.primaryCta}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>

            <a href="#product" className="mkt-btn-secondary mkt-focus">
              {MARKETING_COPY.hero.secondaryCta}
            </a>
          </div>

          <p className="mt-4 text-sm" style={{ color: "var(--mkt-ink-muted)" }}>
            {MARKETING_COPY.hero.reassurance}
          </p>
        </div>

        <div className="lg:col-span-6">
          <figure className="mkt-card overflow-hidden">
            <div
              className="flex items-center justify-between border-b px-4 py-2.5 text-xs"
              style={{
                borderColor: "var(--mkt-border)",
                backgroundColor: "var(--mkt-surface)",
              }}
            >
              <span className="font-medium" style={{ color: "var(--mkt-ink-muted)" }}>
                {MARKETING_COPY.hero.screenshot.caption}
              </span>
              <span
                className="rounded-full px-2.5 py-0.5 font-semibold"
                style={{
                  backgroundColor: "var(--mkt-accent-soft)",
                  color: "var(--mkt-accent)",
                }}
              >
                {MARKETING_COPY.brand.sampleBadge}
              </span>
            </div>

            <div className="relative aspect-[16/10] w-full overflow-hidden">
              <Image
                src={MARKETING_COPY.hero.screenshot.src}
                alt={MARKETING_COPY.hero.screenshot.alt}
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 576px"
                className="object-cover object-top"
              />
            </div>
          </figure>
        </div>
      </div>
    </section>
  );
}