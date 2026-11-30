import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "HumaveliOS — People, Work & Operational Intelligence";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px",
          background: "linear-gradient(135deg, #070b14 0%, #0f172a 65%, #0d2622 100%)",
          color: "#f8fafc",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <div
            style={{
              width: "48px",
              height: "48px",
              borderRadius: "12px",
              background: "#10b981",
              color: "#03150e",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "26px",
              fontWeight: 800,
            }}
          >
            H
          </div>
          <span style={{ fontSize: "28px", fontWeight: 700 }}>HumaveliOS</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "960px" }}>
          <div style={{ fontSize: "54px", fontWeight: 800, lineHeight: 1.1 }}>
            People, Work &amp; Operational Intelligence for Growing Teams
          </div>
          <div style={{ fontSize: "24px", color: "#94a3b8" }}>
            Employee 360 · 30-60-90 Onboarding · ATS Funnel · People Friction Radar
          </div>
        </div>

        <div style={{ fontSize: "20px", color: "#6ee7b7" }}>humavelios.cv</div>
      </div>
    ),
    { ...size }
  );
}
