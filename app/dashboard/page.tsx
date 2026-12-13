import Link from "next/link";
import { IcpForm } from "@/components/icp-form";
import { requirePageUser } from "@/lib/auth/server";
import { collections } from "@/lib/db/repository";
export const metadata = { title: "Your workspace — ProspectIQ" };
export default async function Dashboard() {
  const user = await requirePageUser();
  const c = await collections();
  const runs = await c.runs
    .find(
      { ownerId: user._id },
      { projection: { _id: 1, icp: 1, status: 1, createdAt: 1, progress: 1 } },
    )
    .sort({ createdAt: -1 })
    .limit(20)
    .toArray();
  const active = runs.filter((r) =>
    ["queued", "running"].includes(r.status),
  ).length;
  const saved = runs.reduce((n, r) => n + (r.progress?.researched ?? 0), 0);
  return (
    <main className="dashboard workspace">
      <div className="workspace-topline">
        <span className="workspace-label">YOUR WORKSPACE</span>
        <span className="provider-pill">
          <span className="dot" /> Powered by Olostep
        </span>
      </div>
      <section className="dashboard-heading">
        <div>
          <h1>Good to see you, {user.name.split(" ")[0]}.</h1>
          <p>Find your next customer—and a good reason to get in touch.</p>
        </div>
        <a href="#new-research" className="primary-button">
          New research <span aria-hidden="true">＋</span>
        </a>
      </section>
      <div className="dashboard-stats">
        <div>
          <span>Recent research runs</span>
          <strong>
            {runs.length}
            <small>latest 20</small>
          </strong>
        </div>
        <div>
          <span>Research in progress</span>
          <strong>
            {active}
            <small>queued or active</small>
          </strong>
        </div>
        <div>
          <span>Companies researched</span>
          <strong>
            {saved}
            <small>across recent runs</small>
          </strong>
        </div>
      </div>
      <section className="recent-section">
        <div className="section-row">
          <h2>Your recent research</h2>
          <span>Saved automatically</span>
        </div>
        {runs.length ? (
          <div className="run-table">
            <div className="run-table-head">
              <span>Customer profile</span>
              <span>Status</span>
              <span>Created</span>
              <span />
            </div>
            {runs.map((run) => (
              <Link
                className="run-table-row"
                href={`/runs/${run._id}`}
                key={run._id}
              >
                <div>
                  <strong>{run.icp.industry}</strong>
                  <small>
                    {run.icp.geography} · Up to {run.icp.resultLimit ?? 5}{" "}
                    companies
                  </small>
                </div>
                <span className={`status-badge ${run.status}`}>
                  {run.status}
                </span>
                <time dateTime={run.createdAt}>
                  {new Intl.DateTimeFormat("en", {
                    day: "numeric",
                    month: "short",
                    timeZone: "UTC",
                  }).format(new Date(run.createdAt))}
                </time>
                <span aria-hidden="true">↗</span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="dashboard-empty">
            <span className="empty-symbol">◎</span>
            <div>
              <h3>Your first shortlist starts here.</h3>
              <p>
                Define your ideal customer below. Your research and
                source-backed results will appear here.
              </p>
            </div>
            <a href="#new-research" className="text-link">
              Start researching ↗
            </a>
          </div>
        )}
      </section>
      <section id="new-research" className="dashboard-research">
        <div className="section-row">
          <h2>Start a new investigation</h2>
          <span>From profile to evidence</span>
        </div>
        <div className="home-grid">
          <IcpForm />
          <aside className="research-guide">
            <span className="eyebrow">WHAT HAPPENS NEXT</span>
            <ol>
              <li>
                <span className="step-number">01</span>
                <div>
                  <h3>Find potential customers</h3>
                  <p>
                    Search company websites using your profile and required
                    criteria.
                  </p>
                </div>
              </li>
              <li>
                <span className="step-number">02</span>
                <div>
                  <h3>Investigate the fit</h3>
                  <p>
                    Follow evidence gaps and distinguish verified excerpts from
                    potential opportunities.
                  </p>
                </div>
              </li>
              <li>
                <span className="step-number">03</span>
                <div>
                  <h3>Prepare your approach</h3>
                  <p>
                    Review company-specific observations and generate outreach
                    drafts for confirmed matches.
                  </p>
                </div>
              </li>
            </ol>
            <div className="guide-note">
              <span className="note-icon">↗</span>
              <h3>You stay in control.</h3>
              <p>
                Research up to five companies per run. Inspect the evidence and
                review every draft. Nothing is sent automatically.
              </p>
            </div>
          </aside>
        </div>
      </section>
    </main>
  );
}
