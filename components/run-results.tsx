"use client";
import Link from "next/link";
import { OutreachPanel } from "./outreach-panel";
import { useEffect, useState } from "react";
import {
  terminal,
  type RunView,
  type Qualification,
  type Stage,
} from "@/lib/contracts";
const labels: Record<Qualification, string> = {
  match: "Matches your profile",
  needs_review: "Needs review",
  low_fit: "Low fit",
  excluded: "Does not meet must-haves",
};
const stages: { id: Stage; label: string }[] = [
  { id: "discovering", label: "Discover" },
  { id: "researching", label: "Research" },
  { id: "qualifying", label: "Qualify" },
  { id: "finalizing", label: "Results" },
];
function date(value: string) {
  return new Date(value).toLocaleString();
}
export function RunResults({ id }: { id: string }) {
  const [view, setView] = useState<RunView | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [filter, setFilter] = useState<Qualification | "all">("all");
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    async function poll() {
      try {
        const response = await fetch(`/api/runs/${encodeURIComponent(id)}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.error || "Could not load this run.");
        if (!alive) return;
        setView(data);
        setError("");
        if (!terminal(data.run.status)) timer = setTimeout(poll, 2000);
      } catch (error) {
        if (alive)
          setError(
            error instanceof Error
              ? error.message
              : "Connection lost. Retry to reload saved progress.",
          );
      }
    }
    void poll();
    return () => {
      alive = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [id, retry]);
  if (!view)
    return (
      <main className="workspace run-workspace">
        <Link href="/dashboard" className="back-link">
          ← Back to discovery
        </Link>
        {error ? (
          <div className="alert error" role="alert">
            {error}
            <button
              className="text-button"
              onClick={() => setRetry((r) => r + 1)}
            >
              Retry loading
            </button>
          </div>
        ) : (
          <div className="loading-panel" role="status">
            <span className="spinner" /> Loading your research…
          </div>
        )}
      </main>
    );
  const { run, leads, sources, operations } = view;
  const done = terminal(run.status);
  const active = stages.findIndex((s) => s.id === run.stage);
  return (
    <main className="workspace run-workspace">
      <Link href="/dashboard" className="back-link">
        ← New customer profile
      </Link>
      <section className="results-heading">
        <div>
          <div className="eyebrow">YOUR RESEARCH RUN</div>
          <h1>
            {done ? "The evidence is in." : "Finding your next customer."}
          </h1>
          <p>
            {run.icp.industry} <span className="muted">/</span>{" "}
            {run.icp.geography} <span className="muted">/</span> Up to{" "}
            {run.icp.resultLimit ?? (run.pipelineVersion === 2 ? 5 : 1)}{" "}
            companies
          </p>
        </div>
        <span className={`status-badge ${run.status}`}>
          {run.status.replaceAll("_", " ")}
        </span>
      </section>
      <div className="progress-strip" aria-label="Research progress">
        {stages.map((stage, i) => (
          <div
            key={stage.id}
            className={`progress-step ${i === active ? "active" : ""} ${i < active ? "past" : ""}`}
          >
            <span>{i < active ? "✓" : `0${i + 1}`}</span>
            {stage.label}
          </div>
        ))}
      </div>
      {!done && (
        <div className="live-caption" role="status">
          <span className="spinner" />
          {run.status === "queued"
            ? "Queued for the research worker. You can safely refresh this page."
            : "Research in progress. Results are saved as the worker advances."}
        </div>
      )}
      {error && (
        <div className="alert error" role="alert">
          {error}{" "}
          <button
            className="text-button"
            onClick={() => setRetry((r) => r + 1)}
          >
            Reconnect
          </button>
        </div>
      )}
      {run.error && (
        <div className="alert error" role="alert">
          {run.error}
        </div>
      )}
      {run.warnings.map((warning, i) => (
        <div className="alert" key={i}>
          {warning}
        </div>
      ))}
      {run.progress && (
        <p className="live-caption" role="status">
          {run.progress.discovered} candidate domains · {run.progress.processed}
          /{run.progress.selected} processed · {run.progress.researched} saved ·{" "}
          {run.progress.failedCompanies} with errors
        </p>
      )}
      <div className="result-filters" aria-label="Filter results">
        {(["all", "match", "needs_review", "low_fit", "excluded"] as const).map(
          (value) => (
            <button
              key={value}
              className="text-button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {value === "all" ? "All results" : labels[value]} (
              {value === "all"
                ? leads.length
                : leads.filter((l) => l.qualification === value).length}
              )
            </button>
          ),
        )}
      </div>
      <p className="field-hint">
        Ranked by qualification, then evidence-backed fit and coverage. Unknown
        criteria remain visible.
      </p>
      <div className="results-grid">
        <section className="lead-list" aria-live="polite">
          {leads
            .filter((lead) => filter === "all" || lead.qualification === filter)
            .map((lead) => (
              <article className="lead-card" key={lead._id}>
                <div className="lead-top">
                  <div>
                    <div className={`qualification ${lead.qualification}`}>
                      {labels[lead.qualification]}
                    </div>
                    <h2>
                      {leads.indexOf(lead) + 1}. {lead.displayName}
                    </h2>
                    <a
                      href={lead.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="source-link"
                    >
                      {lead.canonicalDomain} ↗
                    </a>
                  </div>
                  <div className="score">
                    <strong>
                      {lead.fitScore}
                      <span>/100</span>
                    </strong>
                    <small>Evidence-backed fit</small>
                  </div>
                </div>
                <div className="coverage">
                  <div>
                    <span>Evidence coverage</span>
                    <strong>{lead.evidenceCoverage}%</strong>
                  </div>
                  <div className="coverage-track">
                    <span style={{ width: `${lead.evidenceCoverage}%` }} />
                  </div>
                  <p>
                    Fit reflects supported criteria, not buying probability.
                  </p>
                </div>
                <h3 className="section-label">WHY THIS COMPANY FITS</h3>
                {lead.assessments.map((assessment) => {
                  const criterion = run.criteria.find(
                    (c) => c.id === assessment.criterionId,
                  );
                  return (
                    <div className="assessment" key={assessment.criterionId}>
                      <div className="assessment-heading">
                        <h3>{criterion?.label}</h3>
                        <span
                          className={`assessment-status ${assessment.status}`}
                        >
                          {assessment.status === "unknown"
                            ? "Not verified"
                            : assessment.status}
                        </span>
                      </div>
                      <span className="criterion-kind">
                        {criterion?.kind === "exclusion"
                          ? "Exclusion condition: supported means excluded"
                          : criterion?.required
                            ? "Must-have"
                            : "Preference"}
                      </span>
                      <p>{assessment.explanation}</p>
                      {assessment.evidenceIds.map((evidenceId) => {
                        const evidence = lead.evidence.find(
                          (e) => e.id === evidenceId,
                        );
                        const source = sources.find(
                          (s) => s._id === evidence?.sourceId,
                        );
                        if (!evidence || !source) return null;
                        return (
                          <details className="evidence" key={evidenceId}>
                            <summary>
                              View supporting evidence{" "}
                              <span aria-hidden="true">↗</span>
                            </summary>
                            <blockquote>{evidence.excerpt}</blockquote>
                            <a
                              href={source.requestedUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {source.title || lead.canonicalDomain} ↗
                            </a>
                            <small>
                              Retrieved through Olostep ·{" "}
                              {date(source.retrievedAt)}
                            </small>
                          </details>
                        );
                      })}
                    </div>
                  );
                })}
                <OutreachPanel
                  runId={id}
                  leadId={lead._id}
                  ready={done && lead.qualification === "match"}
                  initialDraft={lead.outreachDraft}
                />
                {lead.warnings.length > 0 && (
                  <div className="lead-limitations">
                    <h4>Research limitations</h4>
                    {[...new Set(lead.warnings)].map((warning, i) => (
                      <p key={i}>{warning}</p>
                    ))}
                  </div>
                )}
              </article>
            ))}
          {!!leads.length &&
            !leads.some(
              (l) => filter === "all" || l.qualification === filter,
            ) && <div className="empty-card">No results in this category.</div>}
          {!leads.length && (
            <div className="empty-card">
              <span className="empty-symbol" aria-hidden="true">
                ◎
              </span>
              <h2>
                {done
                  ? "No lead to recommend yet"
                  : "Building the company brief"}
              </h2>
              <p>
                {done
                  ? "Review the research status above. Adjust the profile or resolve the issue, then start a new run."
                  : "We’ll show company fit and source evidence here when research finishes."}
              </p>
              {done && (
                <Link href="/dashboard" className="primary-button">
                  Adjust customer profile →
                </Link>
              )}
            </div>
          )}
        </section>
        <aside className="run-sidebar">
          <section className="side-card">
            <div className="eyebrow">YOUR IDEAL CUSTOMER</div>
            <h3>{run.icp.industry}</h3>
            <dl>
              <dt>Location</dt>
              <dd>
                {run.icp.geography} ·{" "}
                {run.icp.geographyMode === "headquarters"
                  ? "Headquarters"
                  : "Market served"}
              </dd>
              {run.icp.service && (
                <>
                  <dt>Service</dt>
                  <dd>{run.icp.service}</dd>
                </>
              )}
              <dt>Your offering</dt>
              <dd>{run.icp.offering}</dd>
            </dl>
          </section>
          <section className="side-card">
            <div className="eyebrow">RESEARCH ACTIVITY</div>
            <p className="activity-caption">
              Live provider operations, not simulated progress.
            </p>
            {operations.length ? (
              <ol className="operations">
                {operations.map((op) => (
                  <li key={op._id}>
                    <span className={`operation-dot ${op.status}`} />
                    <div>
                      <strong>
                        {op.provider === "olostep" ? "Olostep" : "Gemini"} ·{" "}
                        {op.type}
                      </strong>
                      <small>
                        {op.status}
                        {op.finishedAt
                          ? ` · ${((Date.parse(op.finishedAt) - Date.parse(op.startedAt)) / 1000).toFixed(1)}s`
                          : ""}
                      </small>
                      <small>
                        {op.companyDomain || "Discovery"} · {op.purpose}
                      </small>
                      {op.providerRequestId && (
                        <code title={op.providerRequestId}>
                          {op.providerRequestId}
                        </code>
                      )}
                      {op.errorCode && <small>{op.errorCode}</small>}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted">Waiting for the worker.</p>
            )}
            <div className="run-meta">
              Started {date(run.createdAt)}
              <br />
              Saved run · refresh without re-running
            </div>
          </section>
        </aside>
      </div>
    </main>
  );
}
