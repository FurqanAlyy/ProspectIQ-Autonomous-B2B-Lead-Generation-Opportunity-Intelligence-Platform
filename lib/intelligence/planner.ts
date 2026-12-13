import type { Assessment, Criterion, ResearchDecision } from "../contracts";
import { score } from "../qualification";
import { pageUrls } from "../pipeline/discovery";
export interface PlannerState {
  domain: string;
  criteria: Criterion[];
  assessments: Assessment[];
  urls: string[];
  attemptedUrls: string[];
  searches: number;
  scrapes: number;
  extractions: number;
  newEvidence: boolean;
  steps: number;
  budget: {
    search: number;
    scrape: number;
    extract: number;
    remainingMs: number;
  };
}
export type ResearchPlan = Pick<
  ResearchDecision,
  "action" | "reason" | "criterionIds" | "target"
>;
export function planResearch(s: PlannerState): ResearchPlan {
  const stop = (reason: string): ResearchPlan => ({
    action: "stop",
    reason,
    criterionIds: [],
  });
  if (s.steps >= 5) return stop("Planner iteration limit reached.");
  if (s.budget.remainingMs < 92_000)
    return stop("Insufficient run time for another bounded assessment.");
  if (s.extractions >= 2 || s.budget.extract < 1)
    return stop("Assessment request allowance exhausted.");
  if (score(s.criteria, s.assessments).qualification === "excluded")
    return stop(
      "Mandatory contradiction or exclusion makes further investigation low value.",
    );
  const unresolved = s.criteria.filter((c) => {
    const row = s.assessments.find((a) => a.criterionId === c.id);
    return !row || row.status === "unknown" || row.status === "conflicting";
  });
  const required = unresolved.filter((c) => c.required);
  // Optional gaps are lower priority and never trigger a paid search.
  const targets = required.length ? required : unresolved;
  if (s.newEvidence)
    return {
      action: "assess",
      reason: "New saved evidence may resolve the selected criteria.",
      criterionIds: targets.map((c) => c.id),
    };
  if (!targets.length)
    return stop("All ICP criteria have sufficient evidence.");
  if (s.scrapes >= 3 || s.budget.scrape < 1)
    return stop("Scrape request allowance exhausted.");
  const terms = targets.flatMap((c) =>
    c.id === "geography"
      ? ["about", "contact", "location", "headquarters"]
      : c.id === "industry"
        ? ["about", "company", "services"]
        : (c.label.toLowerCase().match(/[a-z]{3,}/g) ?? []),
  );
  const candidates = pageUrls(s.urls, s.domain, undefined, true).filter(
    (u) =>
      !pageUrls(s.attemptedUrls, s.domain, undefined, true).some(
        (done) =>
          new URL(done).hostname.replace(/^www\./, "") +
            new URL(done).pathname.replace(/\/$/, "") +
            new URL(done).search ===
          new URL(u).hostname.replace(/^www\./, "") +
            new URL(u).pathname.replace(/\/$/, "") +
            new URL(u).search,
      ),
  );
  const relevance = (url: string) =>
    terms.filter((t) => new URL(url).pathname.toLowerCase().includes(t)).length;
  candidates.sort((a, b) => relevance(b) - relevance(a));
  if (candidates.length && (relevance(candidates[0]) > 0 || s.searches > 0))
    return {
      action: "scrape",
      target: candidates[0],
      reason: required.length
        ? "An unseen company page targets unresolved must-haves; reuse the observed URL before searching."
        : "An observed relevant page may resolve an optional preference without another search.",
      criterionIds: targets.map((c) => c.id),
    };
  if (!required.length)
    return stop(
      "No relevant observed page justifies further optional research.",
    );
  if (s.searches >= 1 || s.budget.search < 1)
    return stop(
      "No useful unseen URL remains within the follow-up search allowance.",
    );
  return {
    action: "search",
    target: `site:${s.domain} ${required.map((c) => c.label).join(" ")}`,
    reason:
      "Required evidence is missing or conflicting and no observed page addresses it.",
    criterionIds: required.map((c) => c.id),
  };
}
