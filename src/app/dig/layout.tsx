import type { Metadata, Viewport } from "next";
import { Geologica, Unbounded } from "next/font/google";

import "./dig.css";

// Unbounded (wide, club-flyer energy) for the wordmark, headings and song titles; Geologica for everything else.
const unbounded = Unbounded({ subsets: ["latin"], variable: "--font-dig-display", display: "swap" });
const geologica = Geologica({ subsets: ["latin"], variable: "--font-dig-body", display: "swap" });

export const metadata: Metadata = {
  title: "dig",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "dig" },
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#2f2420",
};

export default function DigLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${unbounded.variable} ${geologica.variable}`}>{children}</div>;
}
