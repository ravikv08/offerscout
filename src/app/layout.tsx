import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OfferScout — your AI job scout",
  description: "OfferScout searches company careers boards for fresh roles that fit you, scores each one against your resume, and tailors your resume truthfully for the jobs you pick.",
  openGraph: { title: "OfferScout — your AI job scout", description: "Fresh roles, honest fit scores, and a tailored resume in minutes." },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
