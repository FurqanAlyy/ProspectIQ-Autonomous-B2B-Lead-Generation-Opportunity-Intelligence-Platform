import Link from "next/link";
import { AuthForm } from "./auth-form";
export function AuthShell({ mode }: { mode: "login" | "signup" }) {
  return (
    <main className="auth-layout">
      <section className="auth-story">
        <div className="eyebrow">LESS GUESSWORK. BETTER CONVERSATIONS.</div>
        <h1>
          Your next customer.
          <br />
          <em>
            A real reason
            <br />
            to connect.
          </em>
        </h1>
        <p>
          From an ideal customer profile to a researched shortlist, with the
          evidence to make your next move.
        </p>
        <div className="auth-proof">
          <span className="proof-icon">↗</span>
          <div>
            <strong>Research with a source trail</strong>
            <p>
              Company fit, opportunity signals, and outreach drafts. Connected
              by evidence.
            </p>
          </div>
        </div>
        <div className="story-bottom">
          <span className="dot" /> Live web research powered by Olostep
        </div>
      </section>
      <section className="auth-content">
        <Link href="/" className="back-link">
          ← Back to home
        </Link>
        <div className="auth-heading">
          <span className="eyebrow">
            {mode === "signup" ? "YOUR NEXT CHAPTER" : "WELCOME BACK"}
          </span>
          <h2>
            {mode === "signup"
              ? "Start with better leads."
              : "Back to better leads."}
          </h2>
          <p>
            {mode === "signup"
              ? "Create your account and build your first evidence-backed shortlist."
              : "Log in to continue your research and pick up where you left off."}
          </p>
        </div>
        <AuthForm mode={mode} />
        <div className="auth-footnote">
          <span aria-hidden="true">◇</span> Your research stays in your
          workspace.
        </div>
      </section>
    </main>
  );
}
