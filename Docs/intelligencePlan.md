# MVP intelligence: implemented scope

Updated December 13, 2026. The original five-capability proposal was narrowed to an MVP planner and signals, followed by evidence-grounded outreach. A knowledge graph and independent multi-source claim verification engine are **not implemented**. The SaaS frontend/authentication layer is now implemented separately.

## Adaptive follow-up planner

`lib/intelligence/planner.ts` is a pure decision function. The existing pipeline discovers companies, scrapes initial pages and obtains an assessment first. Planner state then includes assessments, criteria, observed and attempted URLs, new evidence, action count, company request usage, remaining global budgets and deadline.

Actions are `search`, `scrape`, `assess`, or `stop`:

- Prioritize unresolved required criteria over optional preferences.
- Prefer useful unseen company URLs already observed before paying for search.
- Search the company domain only when a required gap lacks a useful observed URL.
- Assess new saved evidence rather than re-assessing unchanged content.
- Stop on sufficient evidence, exclusion, no useful next action, exhausted attempts/budgets, fewer than 92 seconds remaining for bounded reassessment, or five planner steps.

Per-company totals remain one follow-up search, three scrape attempts and two extraction attempts, including retries. Global maximums remain 8 searches, 15 scrapes, 10 extractions, three concurrent operations and 240 seconds. `lead.researchDecisions` retains selected actions, criterion IDs, targets, reasons, outcomes and stopping decisions. Failed follow-ups do not erase prior validated research.

This is deterministic adaptive follow-up research, not a multi-agent system, arbitrary tool execution, or a globally optimal scheduling algorithm.

## Opportunity signals

The existing Gemini extraction can include up to five structured signal candidates: hiring, expansion, new products/services, technology adoption, partnerships and announcements. `lib/intelligence/signals.ts` validates source existence, company/run association, source hash, provider provenance, domain and exact quote. Conservative category/negation checks filter unsupported candidates.

Published observations contain the source excerpt, URL and observation metadata. Potential business opportunities and suggested approaches are distinct conditional suggestions connected to the user's offering. A hiring page does not prove budget, a business problem or buying intent. Retrieval time does not prove event freshness; independent corroboration remains unverified. No extra model call is required for signal extraction.

## Evidence-grounded outreach

`lib/contracts/outreach.ts` defines the structured plan and saved draft shapes. During normal Gemini extraction, an optional plan selects a short exact quote, source and constrained subject/invitation intents. `lib/intelligence/outreach.ts` accepts only plans grounded in a supported criterion citation or validated signal on that company's source.

When requested through `POST /api/runs/:id/leads/:leadId/outreach`, the repository loads terminal research, recomputes qualification, revalidates source evidence and constructs an email subject/body plus LinkedIn connection/follow-up text. Personalization rationale and references accompany the draft. The user's offering is presented as an offering, not an established need at the prospect.

Only confirmed matches with usable plans receive personalized drafts. Missing evidence, disqualification or historical records without plans produce a saved limitation. Repeated calls return the saved draft through conditional persistence, with no additional Gemini/Olostep requests. The owner-only endpoint never sends messages.

## Compatibility and limitations

`researchDecisions`, `opportunities`, `outreachPlan`, and `outreachDraft` are optional additions embedded in lead documents. No intelligence migration or graph collections were added. Old runs stay unchanged; restart the worker and create new research to use the updated extraction. Existing result APIs expose saved intelligence under owner checks; the UI does not provide a separate graph or full planner visualization.

Exact quote matching is provenance validation, not a general entailment engine. Assessment conflicts are merged conservatively, but there is no separate claim store with SUPPORTED/CONTRADICTED/UNVERIFIED/OUTDATED statuses. Signals can be absent even for a qualified company. Constrained draft composition favors grounding over unrestricted writing flexibility.

## Validation

Planner, signal, outreach and regression cases are in `tests/planner.test.ts`, `tests/signals.test.ts`, `tests/outreach.test.ts`, `tests/outreach-api.test.ts` and the existing pipeline/evidence suites. Latest full checks: 120 unit/provider/API tests, 11 MongoDB integration tests, TypeScript and production build passed. A fresh live run of the upgraded pipeline and manual browser review remain pending; use [tests.md](tests.md).
