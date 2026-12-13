import type { Metadata } from "next";
import Link from "next/link";
import { SiteNav } from "@/components/site-nav";
import "./globals.css";
export const metadata: Metadata = {
  title: "ProspectIQ — Evidence before outreach",
  description:
    "Discover B2B companies and understand their fit with live, source-backed research.",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>
        <a href="#main-content" className="skip-link">
          Skip to content
        </a>
        <SiteNav />
        <div id="main-content">{children}</div>
        <footer className="site-footer">
          <span>Evidence before outreach.</span>
          <nav aria-label="Footer navigation">
            <Link href="/login">Log in</Link>
            <Link href="/signup">Create an account</Link>
          </nav>
        </footer>
      </body>
    </html>
  );
}
