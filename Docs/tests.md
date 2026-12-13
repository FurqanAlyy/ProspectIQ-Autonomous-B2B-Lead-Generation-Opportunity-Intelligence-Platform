# Running and testing the complete application

Updated December 13, 2026. Automated tests and real-provider/browser acceptance serve different purposes. Passing mocks does not establish live provider compatibility or visual quality.

## 1. Start a development environment

Follow [setup.md](setup.md). In brief:

```bash
npm ci
```

Create `.env.local` from the example only if absent, fill its settings, then:

```bash
npm run check:config
npm run db:init
```

Use two terminals:

```bash
npm run dev
```

```bash
npm run worker:dev
```

Open `http://localhost:3000`, register at `/signup`, and use `/dashboard`. Verify `http://localhost:3000/api/health`: HTTP 200 with `ready`, `configured`, `database` and `worker` true. Readiness checks connectivity/heartbeat, not live provider credentials.

## 2. Automated regression checks

```bash
npm test
npm run test:integration
npm run typecheck
npm run build
```

| Suite                                                                  | Coverage                                                                                                                                         |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `api.test.ts`, `providers.test.ts`                                     | Request validation, readiness, provider parsing/errors, safe contracts                                                                           |
| `research.test.ts`, `phase2.test.ts`, `retry.test.ts`                  | Pipeline, multiple companies, budgets, retry behavior and failure preservation                                                                   |
| `evidence-quality.test.ts`                                             | Geography/evidence quality and qualification regression cases                                                                                    |
| `planner.test.ts`                                                      | Gap-based choices, repeated URLs, stopping and budget rules                                                                                      |
| `signals.test.ts`                                                      | Categories, evidence grounding, invalid/negative signals and inference separation                                                                |
| `outreach.test.ts`, `outreach-api.test.ts`                             | Draft generation, evidence checks, insufficient evidence and HTTP behavior                                                                       |
| `auth.test.ts`, `auth-api.test.ts`                                     | Password hashing, schemas, session input handling, cookies, credentials and logout                                                               |
| `diagnostics.test.ts`, `saved-assessment.test.ts`, `audit-run.test.ts` | Saved-run diagnostics and structural checks                                                                                                      |
| `persistence.integration.test.ts`                                      | Transactions, atomic claims, concurrency admission, HTTP contract, recovery, source privacy, idempotent drafts, ownership and session revocation |

The integration suite uses `mongodb-memory-server` with a disposable single-node replica set, not the database from `.env.local`. Its first run may download the MongoDB binary to `/tmp/lead-finder-mongo-binaries`. Network access, local socket binding and executable permission are required. `EPERM` means the environment blocked execution; it is not a passed suite. Do not disable tests to hide it.

To focus a unit suite:

```bash
npm test -- tests/planner.test.ts
npm test -- tests/outreach.test.ts
```

## 3. Live provider acceptance

This spends Olostep/Gemini credits and writes to the configured app database. Use a development/demo database. **Stop the normal worker first**: the standalone script owns execution and can otherwise race with it. The web server is not needed for these commands.

```bash
npm run smoke:live -- --preflight
npm run smoke:live
```

Preflight creates no run and calls no providers. The second command creates a real one-company run. Save its run ID. Expected success: status `completed`, validated evidence, and completed Olostep Search, Olostep Scrape and Gemini extraction. Real web content may produce fewer leads or legitimate unknowns; do not change assertions or fabricate evidence to force a match.

For multi-company acceptance:

```bash
npm run smoke:live -- --limit 5
npm run inspect:run -- <run-id>
npm run audit:run -- <run-id>
```

Verify request usage stays at or below 8/15/10 and the bounded research deadline. Every retry counts. A failed operation can remain in history even when the run completes after recovery. Partial results must remain saved and inspectable.

A successful structural audit is not semantic approval: manually compare each excerpt to its criterion and sales interpretation. For exactly-one-source failures, `npm run check:gemini -- <run-id>` can reuse the saved page without new Olostep calls, but it spends Gemini quota and leaves the saved run unchanged.

Assign CLI research to your registered account, then restart the ordinary worker:

```bash
npm run assign:run -- <run-id> <registered-email>
npm run worker:dev
```

Open `/runs/<run-id>` while signed in as that account. CLI runs are ownerless until explicitly assigned.

## 4. Browser acceptance: accounts and privacy

Use two separate browser profiles/private sessions for accounts A and B. These are manual checks; no browser E2E runner is currently configured.

- [ ] `/` loads with hero, features, how-it-works, signup/login CTAs and footer; links navigate correctly.
- [ ] Invalid signup name/email/password shows validation; passwords require at least 12 characters.
- [ ] Valid signup creates a real account and redirects to dashboard. Duplicate registration has a safe error.
- [ ] Wrong login password has a safe error; correct login works. Signed-in visits to login/signup redirect to dashboard.
- [ ] Refresh retains the session. Logout clears it; dashboard and research pages redirect to login afterward.
- [ ] A valid research API URL without a session returns 401, not result data.
- [ ] Account B cannot read account A's run or lead endpoints or generate its outreach; inaccessible runs return 404.
- [ ] A historical ownerless run is inaccessible until explicitly assigned. Assignment to another owner is refused.
- [ ] Account data/password hashes/session tokens are not exposed in JSON responses or client bundles. Session cookie is HttpOnly and SameSite=Lax, and Secure over hosted production HTTPS.

Do not manually brute-force production accounts to check throttling. Automated/local controlled tests are the appropriate place for rate-limit behavior.

## 5. Browser acceptance: research and intelligence

- [ ] Start a new profile from dashboard, first with one company and then up to five. Verify offering and geography interpretation are explicit.
- [ ] Submission navigates to a saved run; refresh does not duplicate research. The dashboard later lists that owned run.
- [ ] Progress changes from queued/running to a terminal state; provider errors are readable without exposing secrets.
- [ ] Results have distinct company domains, deterministic scores, qualifications, and visible unknown/conflicting criteria where appropriate.
- [ ] Open source URLs and verify excerpts actually support each claim. A UK address alone must not become proof of serving all UK customers or headquarters location.
- [ ] Inspect `researchDecisions` in the authenticated run API response if not shown in the UI. Reasons correspond to actual missing criteria, attempts do not repeat completed URLs, and a stopping reason is recorded when the planner runs.
- [ ] Inspect `opportunities` when present. Observations are company-specific cited excerpts; opportunities and sales approaches are hypotheses. No invented hiring, funding, urgency or buying intent.
- [ ] No signals is an acceptable outcome. Use deterministic signal tests for specific categories rather than expecting changing live websites to contain every category.
- [ ] Filter/reopen results and verify saved evidence is retained after refresh.

## 6. Browser acceptance: outreach

- [ ] On a qualified match with a valid new research plan, select **Generate outreach drafts**.
- [ ] Verify email subject/body and short LinkedIn connection/follow-up text reference an actual cited observation and the seller's offering.
- [ ] Review personalization reasoning and follow references to the same company/source.
- [ ] No inference is stated as a confirmed need, pain point or buying intent.
- [ ] Repeat generation and refresh: the same saved draft returns, without extra provider operations.
- [ ] For old runs without plans, missing evidence, or unqualified leads, verify a clear limitation/withheld behavior. Do not treat absence of a draft as a reason to invent facts.
- [ ] Verify there is no send action, LinkedIn automation or CRM side effect.

## 7. Recovery, responsiveness and release checks

Use a disposable local research run for interruption testing; it can consume credits. Stop its worker during execution, restart it, and inspect recovery after the stale-heartbeat window (90 seconds). Previously saved leads should survive as partial; no saved results yields failed. The run must not silently restart or be revived by late updates. Automated integration tests cover this deterministically; manual timing is less predictable. Queue expiry is 2 minutes without a healthy worker or 15 minutes with one.

Check widths around 1440px, 768px and 390px in browser responsive tools. Inspect navigation, auth forms, dashboard history, ICP inputs, source cards, draft text and footer for overflow. Verify keyboard tab order, visible focus, labels/errors, readable contrast, reduced-motion behavior and no unexpected console errors. Retry extension-injected hydration warnings with extensions disabled before attributing them to application code.

For production:

```bash
npm run build
npm run start
```

Run `npm run worker:start` separately. Test auth via HTTPS because production cookies are Secure. Follow [deployment.md](deployment.md) for hosted acceptance and provider/database environment isolation.

## Latest recorded results

As of the preceding implementation validation on December 13, 2026:

- 120 unit/provider/API tests passed across 15 files.
- 11 MongoDB integration tests passed.
- TypeScript and production build passed.
- Historical live run `51a26991-9e70-4154-b4c9-f14ce6a0862b` completed with five leads and sixteen excerpts, recovering a Gemini 503.
- That run predates later intelligence/outreach/auth changes. Fresh full-feature live acceptance remains pending.
- Browser visual review was unavailable; no browser was connected, and a production server bind attempt failed with `EPERM`. Hosted verification and deployment remain pending.

This documentation-only update does not claim a new provider run or browser acceptance. Record future results with date, revision, environment, commands, run IDs, counts, failures and limitations—never credentials.
