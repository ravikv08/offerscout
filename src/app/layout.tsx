import type { Metadata } from "next";
import { Bricolage_Grotesque, Figtree, JetBrains_Mono } from "next/font/google";
import "./globals.css";

// The artifact loaded these from a Google Fonts <link>. next/font self-hosts them at
// build time instead, so there is no third-party request and no flash of fallback type.
const display = Bricolage_Grotesque({ subsets: ["latin"], weight: ["600", "800"], variable: "--display", display: "swap" });
const body = Figtree({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--body", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--mono", display: "swap" });

export const metadata: Metadata = {
  title: "OfferScout — your AI job scout",
  description: "OfferScout searches company careers boards for fresh roles that fit you, scores each one against your resume, and tailors your resume truthfully for the jobs you pick.",
  openGraph: { title: "OfferScout — your AI job scout", description: "Fresh roles, honest fit scores, and a tailored resume in minutes." },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
