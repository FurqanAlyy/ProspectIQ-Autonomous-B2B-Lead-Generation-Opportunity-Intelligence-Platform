import Link from "next/link";
import { pageUser } from "@/lib/auth/server";
import { SignoutButton } from "./signout-button";
export async function SiteNav() {
  const user = await pageUser().catch(() => null);
  return (
    <header className="site-header">
      <Link href="/" className="brand" aria-label="ProspectIQ home">
        <span className="brand-mark" aria-hidden="true">
          ↗
        </span>
        ProspectIQ<span className="brand-label">EVIDENCE INTELLIGENCE</span>
      </Link>
      <nav className="main-nav" aria-label="Main navigation">
        {user ? (
          <>
            <Link href="/dashboard" className="nav-workspace">
              Workspace <span aria-hidden="true">↗</span>
            </Link>
            <SignoutButton />
          </>
        ) : (
          <>
            <Link href="/#how-it-works" className="nav-about">
              How it works
            </Link>
            <Link href="/login" className="nav-login">
              Log in
            </Link>
            <Link href="/signup" className="primary-button nav-cta">
              Sign up <span aria-hidden="true">↗</span>
            </Link>
          </>
        )}
      </nav>
    </header>
  );
}
