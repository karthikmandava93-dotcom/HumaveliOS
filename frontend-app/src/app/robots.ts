import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.humavelios.cv").replace(/\/+$/, "");
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/privacy", "/terms"],
      disallow: ["/app", "/api"],
    },
    sitemap: `${base}/sitemap.xml`,
  };
}
