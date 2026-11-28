import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://www.humavelios.cv"),
  title: {
    default: "HumaveliOS | People. Work. Intelligence.",
    template: "%s | HumaveliOS",
  },
  description: "HumaveliOS — People. Work. Intelligence. A modern operating system for teams, workflows, and intelligent collaboration.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "HumaveliOS | People. Work. Intelligence.",
    description: "HumaveliOS — People. Work. Intelligence. A modern operating system for teams, workflows, and intelligent collaboration.",
    url: "https://www.humavelios.cv",
    siteName: "HumaveliOS",
    images: [
      {
        url: "/humavelios-banner.png",
        width: 1200,
        height: 630,
        alt: "HumaveliOS - People. Work. Intelligence.",
      },
    ],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "HumaveliOS | People. Work. Intelligence.",
    description: "HumaveliOS — People. Work. Intelligence. A modern operating system for teams, workflows, and intelligent collaboration.",
    images: ["/humavelios-banner.png"],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
