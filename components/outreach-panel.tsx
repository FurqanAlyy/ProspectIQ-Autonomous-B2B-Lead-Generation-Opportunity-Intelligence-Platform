"use client";
import { useState } from "react";
import {
  outreachDraftSchema,
  type OutreachDraft,
} from "@/lib/contracts/outreach";
export function OutreachPanel({
  runId,
  leadId,
  ready,
  initialDraft,
}: {
  runId: string;
  leadId: string;
  ready: boolean;
  initialDraft?: OutreachDraft;
}) {
  const [draft, setDraft] = useState(initialDraft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function generate() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `/api/runs/${encodeURIComponent(runId)}/leads/${encodeURIComponent(leadId)}/outreach`,
        { method: "POST" },
      );
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.error || "Could not generate drafts.");
      setDraft(outreachDraftSchema.parse(body.draft));
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not load drafts.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="lead-limitations" aria-label="Personalized outreach">
      <h3>Personalized outreach</h3>
      {!draft && (
        <>
          <p>
            Prepare email and LinkedIn drafts using this company’s cited
            research. Nothing is sent.
          </p>
          <button
            className="text-button"
            type="button"
            disabled={!ready || busy}
            onClick={generate}
          >
            {busy ? "Preparing drafts…" : "Generate outreach drafts"}
          </button>
          {!ready && (
            <p>
              Available when research finishes and the company is a confirmed
              match.
            </p>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {draft && (
        <>
          <p>{draft.limitation}</p>
          {draft.email && (
            <details className="evidence">
              <summary>Cold email draft</summary>
              <p>
                <strong>{draft.email.subject}</strong>
              </p>
              <p style={{ whiteSpace: "pre-wrap" }}>{draft.email.body}</p>
            </details>
          )}
          {draft.linkedin && (
            <details className="evidence">
              <summary>LinkedIn drafts</summary>
              <h4>Connection message</h4>
              <p>{draft.linkedin.connectionMessage}</p>
              <h4>Optional follow-up</h4>
              <p style={{ whiteSpace: "pre-wrap" }}>
                {draft.linkedin.followUpMessage}
              </p>
            </details>
          )}
          {draft.personalization && (
            <details className="evidence">
              <summary>Why this personalization?</summary>
              <p>{draft.personalization.explanation}</p>
              <p>
                Supported criteria:{" "}
                {draft.personalization.matchedCriteria
                  .map((c) => c.label)
                  .join("; ")}
              </p>
              {draft.personalization.references.map((ref) => (
                <blockquote key={ref.sourceId}>
                  {ref.excerpt}
                  <br />
                  <a href={ref.url} target="_blank" rel="noopener noreferrer">
                    View source ↗
                  </a>
                  <small>
                    Observed {new Date(ref.observedAt).toLocaleString()}
                  </small>
                </blockquote>
              ))}
            </details>
          )}
        </>
      )}
    </section>
  );
}
