# Coding-agent handoff

**Last updated: December 13, 2026.** Written after the other documentation updates. Start here to locate a small change without rereading the entire repository. This is a current-state map, not permission to skip the relevant implementation or tests. If code later differs, verify it and update this file.

## Product and decisions already made

The application is **ProspectIQ**, an evidence-based B2B lead finder for the Agents at Work (Olostep) hackathon, December 12–13, 2026. The selected problem is finding B2B companies that match a seller's ICP and explaining why. The user prioritized a working MVP, Olostep as the central live-data provider, preserved reliability, and practical sales value.

Implemented in order: foundation and real provider path; multi-company research; reliability/evidence hardening; adaptive follow-up research and opportunity signals; grounded outreach drafts; premium SaaS landing/auth/dashboard with real account isolation. The latest task updated all root Markdown and added deployment/testing/command guides. It did not deploy services or change runtime code.

An earlier broad five-feature intelligence proposal was narrowed. **There is no evidence knowledge graph or standalone multi-source semantic claim-verification engine.** Do not assume either exists because it appears in historical conversation. No automatic sending, LinkedIn automation, CRM, payment system, password recovery, email verification, or browser E2E runner exists.

## First rules to preserve

1. Read `AGENTS.md`, including the installed Next.js guide requirement. Next.js 16.5.1 in this project may differ from remembered APIs. Relevant docs are under `node_modules/next/dist/docs/`.
2. Keep Olostep Search/Scrape as the live web source. Gemini interprets supplied pages; no alternate research provider/fake production results.
3. Preserve deterministic scores, quote/source/company validation, geography guard, budget accounting, retries, transactions, ownership guards and recovery.
4. Treat observations as evidence of a public statement, not proof of buying intent or a confirmed need. Keep sales inferences conditional.
5. No secrets in logs, browser bundles, Markdown, test fixtures or `NEXT_PUBLIC_` variables. Do not read/print `.env.local` to summarize configuration.
6. Keep changes additive for historical MongoDB documents. Never automatically expose unassigned research to newly registered users.
7. Do not increase limits or remove tests to make a feature pass. Report unperformed/blocked checks honestly.

## Runtime and startup

- Next.js App Router + React + TypeScript, Node backend; no Python/FastAPI.
- MongoDB official driver, Zod contracts, native fetch/provider wrappers, CSS with Tailwind tooling. No ORM or new auth dependency.
- `npm run dev` starts web; `npm run worker:dev` starts the separate watching worker. Both are required for browser research.
- `npm run build` then `npm run start` serves production web. `npm run worker:start` remains separate. Production auth uses Secure cookies, so acceptance needs HTTPS.
- Required: `MONGODB_URI`, `OLOSTEP_API_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`. Optional: `MONGODB_DB` (default `lead_finder`), `MAX_RUNS_PER_DAY` (default 20, integer 1–1000).
- Node >=22 is declared; Node 24 is the documented consistent deployment choice. Atlas/replica-set Mongo is mandatory for transactions.
- Worker/scripts load local env through `scripts/env.ts`; existing process variables win.
- `npm run db:init` initializes research/auth indexes. `check:config` checks DB/config, not live providers.

## Where to edit for common small tasks

| Task                         | Start with                                                                                           | Nearby checks                                      |
| ---------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Landing copy/layout          | `app/page.tsx`, `app/globals.css`                                                                    | Build, responsive manual check                     |
| Header/footer                | `components/site-nav.tsx`, `components/signout-button.tsx`, `app/layout.tsx`, `app/icon.svg`         | Auth state and links                               |
| Signup/login layout          | `components/auth-shell.tsx`, `components/auth-form.tsx`, `app/login/page.tsx`, `app/signup/page.tsx` | Auth unit/API tests                                |
| Dashboard/history            | `app/dashboard/page.tsx`                                                                             | Owner filter, latest-20 query, auth redirect       |
| ICP inputs                   | `components/icp-form.tsx`, `lib/contracts/index.ts`                                                  | API validation, normalization and scoring tests    |
| Results/source/draft display | `components/run-results.tsx`, `components/outreach-panel.tsx`                                        | Preserve API contracts and `/dashboard` navigation |
| Session/password behavior    | `lib/auth/contracts.ts`, `service.ts`, `server.ts`, `app/api/auth/[action]/route.ts`                 | Auth tests + Mongo integration                     |
| Run submission or privacy    | `app/api/runs/route.ts`, nested run/lead routes, `app/runs/[id]/page.tsx`                            | Owner/session checks, API/integration tests        |
| Queue/admission/persistence  | `lib/db/repository.ts`, `lib/db/mongodb.ts`, `worker/index.ts`                                       | Replica-set integration suite                      |
| Discovery/page selection     | `lib/pipeline/discovery.ts`, `urls.ts`, `research.ts`                                                | Phase2/research/provider tests                     |
| Follow-up decision policy    | `lib/intelligence/planner.ts`                                                                        | Planner tests plus pipeline budget tests           |
| Signals                      | `lib/intelligence/signals.ts`, candidate contracts, Gemini schema/prompt                             | Signal/evidence regression tests                   |
| Draft logic                  | `lib/intelligence/outreach.ts`, `lib/contracts/outreach.ts`, repository `generateOutreachDraft`      | Outreach unit/API/persistence tests                |
| Provider integration         | `lib/providers/olostep.ts`, `gemini.ts`, `http.ts`                                                   | Provider parsing, retries, live smoke if warranted |
| Qualification                | `lib/qualification/index.ts`, `geography.ts`, `normalizeCriteria` in contracts                       | Evidence/scoring/phase2 tests                      |
| Troubleshooting CLI          | `scripts/`, `lib/diagnostics/`                                                                       | Diagnostics/audit/saved-assessment tests           |

## Research execution, precisely

Browser POST validates ICP and session, then `createRun(requestKey, icp, ownerId)` writes a queued run in a transaction. The worker polls Mongo, atomically claims a run, and calls `executeResearch`. It processes one run at a time; deploy one worker for this MVP.

Discovery uses three Olostep queries, deduplicates company domains and selects up to the requested count. Initial company research remains predefined (up to two initial pages and an assessment); the **follow-up** phase is adaptive. Gemini returns structured assessments and optional signal/outreach candidates. Source validation and deterministic qualification run before persistence.

`planResearch` is a pure state-based function: prefer unseen relevant observed pages, search same-domain for missing required criteria only, assess new evidence, or stop. Required gaps take priority. Optional gaps do not trigger paid searches. It stops after five planner steps, on exclusion, enough evidence, no useful action, exhausted allowances, or under 92 seconds remaining for another bounded assessment. Decision reasons/outcomes/targets are stored on the lead.

### Hard bounds

For requested count `n` (1–5): searches `3+n`, scrapes `3n`, Gemini attempts `2n`. Maximum 8/15/10, three concurrent provider operations, 240-second run deadline. Per company: at most one follow-up search, three scrape attempts, two model attempts including retry/reassessment. Search timeout 25s, Scrape 60s, Gemini 90s. All calls remain subject to run cancellation/deadline.

Gemini 503 or request timeout permits at most one retry with 1–2s jitter only when enough time remains for the bounded request. Schema/auth failures are not retried. Retry attempts consume ordinary caps. The Gemini adapter has model-specific LOW thinking handling for the exact configured `gemini-3.8-flash` name; do not generalize it to arbitrary models or assume model access from the string alone.

### Evidence and scoring

`normalizeCriteria`: industry/geography required by default, weight 2 (optional weight 1); service optional weight 1 or required weight 2; max three preferences weight 1; max two exclusions weight 0. Unknowns remain in the positive-score denominator. Mandatory contradiction or supported exclusion => excluded; unresolved required/exclusion => needs_review; otherwise >=70 => match, below => low_fit. Fit is not purchase probability.

Exact source excerpts, run/lead association, Olostep provenance, content hashes and company domains are checked. A conservative English geography guard rejects insufficient location statements. Assessments merge conflicts rather than silently overwriting them. Saved full content stays server-side; public source projections omit content and hash. This is not a universal semantic proof engine.

## Signals and drafts

`LeadResult.opportunities?` contains validated source observations for hiring, expansion, new product/service, technology adoption, partnership and announcement categories. Gemini supplies at most five candidates within the existing assessment call. Category/negation checks are conservative. Description is an exact excerpt; suggested opportunity/approach is conditional. Retrieval date is not event publication date; independent corroboration/freshness is not established.

`outreachPlan?` is a Gemini-selected, schema-validated plan from the same research response: source, short exact excerpt and enumerated intents. It must ground in a supported criterion citation or accepted opportunity observation. No separate paid draft call exists.

`POST /api/runs/:id/leads/:leadId/outreach` checks session/ownership, requires terminal research, revalidates qualification and grounding, composes constrained email and LinkedIn drafts, then stores `outreachDraft?` idempotently. Only confirmed matches with sufficient grounding receive personalization; otherwise a limitation is saved. Concurrent generation saves one result. Never add uncited model prose as a factual company claim. Nothing sends messages.

## MongoDB and compatibility

Research collections: `runs`, `leads`, `sources`, `operations`, `admission`, `workers`. Auth collections: `users`, `sessions`, `auth_limits`.

Important names: `lead.canonicalDomain`; source `requestedUrl`, `leadId`, `runId`, `contentHash`, `providerRequestId`, `retrievedAt`; run optional `ownerId`. Embedded optional lead fields are `researchDecisions`, `opportunities`, `outreachPlan`, `outreachDraft`. Old documents do not need backfilled intelligence.

Unique indexes include run request key, `(runId, canonicalDomain)` leads, `(leadId, requestedUrl)` sources, and normalized user email. Runs are indexed by owner/date and status/date. Auth session/rate-limit expiration indexes use TTL.

`createRun` updates singleton `admission._id=global` inside a transaction before counts/insertion. This serializes admission across concurrent requests. Limits: three queued/running globally and configured rolling-day count globally, not per user. Idempotency compares owner and payload; a key reused by another owner conflicts. Do not put provider calls inside transaction retry callbacks.

Worker heartbeat every 10s; health requires heartbeat within 30s. Recovery treats stale running heartbeat after 90s as failed/partial depending on saved results. Queued runs get 15min with a healthy worker (90s freshness in recovery), 2min otherwise. Late updates must not revive terminal runs. Recovery preserves results, not resumable execution of the old job.

## Auth and routes

`users`: normalized unique email, name, salted scrypt hash. Password requirement 12–128 characters at signup. Tokens are random 32-byte hex strings in `lf_session`; only SHA-256 hashes are stored in Mongo, expiry 7 days. HttpOnly/SameSite=Lax, Secure in production. Login/signup rotates prior session, logout revokes. Reads enforce expiry before eventual TTL deletion. Auth throttle: global signup20/login100 per minute; account10 per15min. No external auth service or secret setting.

Public: `/`, `/login`, `/signup`, safe `/api/health`, auth POST routes. Protected: `/dashboard`, `/runs/:id`, run/lead GET APIs, run POST and outreach POST. User identity is server-derived; client owner IDs are not accepted. Owner-inaccessible runs return404; absent sessions return401 in APIs or page redirect to login. Same-origin checks protect mutations.

Historical and CLI runs remain ownerless and inaccessible through the UI until local explicit assignment:

```bash
npm run assign:run -- <run-id> <registered-email>
```

The command refuses reassignment to a different owner. It is an administrative local tool, not a public API. Authentication did not change the worker's ability to process CLI research.

## Tests, live checks and known status

See [commands.md](commands.md) for every script and [tests.md](tests.md) for complete manual acceptance.

```bash
npm test
npm run test:integration
npm run typecheck
npm run build
```

Latest preceding implementation results: **120 unit/provider/API tests (15 files), 11 Mongo integration tests, TypeScript and production build passed**. Mongo integration starts an isolated disposable replica set, can download its binary and needs sockets. It does not use the app database. Restricted environments have intermittently returned `EPERM`; report that as blocked, never passed.

Historical real run `51a26991-9e70-4154-b4c9-f14ce6a0862b`: completed, five leads, sixteen excerpts, recovered one503. It predates the later planner/signals/outreach/auth/UI additions. A fresh complete live run remains pending. Browser visual review was unavailable and a production server bind attempt was blocked by EPERM. No deployment is completed.

For live smoke, stop the ordinary worker, then use `smoke:live -- --preflight`, followed by `smoke:live` or `smoke:live -- --limit 5`. These real runs spend credits and persist ownerless results. Assign to an account for UI review, then restart worker. `inspect:run` and `audit:run` are read-only/no-cost. `check:gemini` spends up to two model attempts using exactly one saved page and does not modify the run; it is not a general retry for multi-source research.

## Deployment and next steps

[deployment.md](deployment.md) documents Vercel web + Render worker or Render web + Render worker, using shared Atlas. Next.js hosting alone does not start `worker/index.ts`. Use one worker and consistent environment/revision; do not introduce request-handler background loops. Render web start is `npm run start -- --port $PORT`. Hosted auth needs HTTPS. Preview/test databases should be isolated from production.

Next release gates: fresh paid intelligence/outreach run, manual evidence review, two-account browser isolation, responsive/keyboard checks, hosted readiness and complete demo. The previous user wanted polished frontend and then current documentation; do not treat the historical larger proposal as authorization to implement deferred infrastructure or deploy automatically.

## Documentation maintenance

- `readme.md`: concise product/status/index.
- `setup.md`: local environment and startup.
- `documentation.md`: current PRD, workflow, logical ERD, scoring, API/security/recovery.
- `systemDesign.md`: detailed system design, architecture invariants, state machines, and data/security boundaries.
- `phasePlan.md`: implemented phases versus acceptance/deployment/submission gates.
- `intelligencePlan.md`: actual planner/signals/outreach scope.
- `deployment.md`: hosting instructions with official source links.
- `tests.md`: automated and manual acceptance, recorded limitations.
- `commands.md`: all npm scripts and cost/mutation notes.
- `AGENTS.md`: preserved framework guidance plus pointer here.

For a small feature, read this handoff, the relevant contracts/module from the map, and applicable Next.js docs; implement the minimal coherent change, add meaningful regression coverage, run relevant checks, and update the affected guide plus this handoff. No full-repository audit is needed unless the change crosses boundaries or the actual code contradicts this context.

## Rate-limit recovery update

Gemini requests within each run now execute serially. A Gemini HTTP 429 pauses further model calls for that run, retaining saved sources/assessments without repeatedly consuming quota. Initial company research with no usable sources now saves an unqualified card with explicit incomplete-research explanations. Absent assessments after provider failure no longer produce misleading missing/duplicate warnings. Lead warnings are deduplicated. This does not repair historical runs or guarantee account quota availability; restart the worker and submit new research after resolving the provider limit.
