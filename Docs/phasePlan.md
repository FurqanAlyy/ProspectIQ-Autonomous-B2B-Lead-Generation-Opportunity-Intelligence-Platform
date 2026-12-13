# Implementation phases and release gates

Updated December 13, 2026. Completed development is separate from live/demo acceptance.

| Phase                              | Scope                                                                                              | Status                                                    |
| ---------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 1 — Foundation                     | Next.js/TypeScript, MongoDB, provider abstractions, initial one-company research, setup scripts    | Implemented; historical live path passed                  |
| 2 — Multi-company research         | 1–5 companies, discovery deduplication, page research, bounded budget, ranked results              | Implemented; historical five-company run completed        |
| 3 — Reliability and evidence       | Retries, progress, transactional admission, recovery, evidence audit, geography guard              | Implemented; current regression/integration checks passed |
| 4 — MVP intelligence               | Adaptive follow-up planner and source-grounded opportunity signals                                 | Implemented; fresh live acceptance pending                |
| 5 — Sales drafts                   | Gemini-selected plan, validated email/LinkedIn drafts, source rationale and idempotent persistence | Implemented; fresh live/browser acceptance pending        |
| 6 — SaaS frontend and accounts     | Landing, signup, login, protected dashboard, ownership and historical-run assignment               | Implemented; browser visual acceptance pending            |
| 7 — Release validation and hosting | Final live acceptance, Vercel/Render setup, hosted account checks and monitoring                   | Guides prepared; not deployed                             |
| 8 — Submission                     | Public repository, demo video and X/LinkedIn posts                                                 | Pending                                                   |

## Current engineering baseline

Latest implementation verification passed 120 unit/provider/API tests, 11 MongoDB integration tests, TypeScript and production build. The latest historical real provider result supplied by the user contained five leads and sixteen excerpts with one recovered Gemini 503. It predates the later intelligence, outreach and authentication extensions.

## Next phase: acceptance before deployment

1. Follow [tests.md](tests.md), including a fresh paid run and manual source review.
2. Verify real signup/login/logout, dashboard routing and two-account isolation.
3. Confirm planner decisions and stop reasons, opportunity fact/inference separation, and grounded draft/insufficient-evidence behavior.
4. Check desktop, tablet, mobile, keyboard navigation and refresh persistence in a connected browser.
5. Resolve any failures without loosening budgets, scoring or evidence rules.

## Hosting and submission

Use [deployment.md](deployment.md). Keep one persistent worker sharing MongoDB with the web application. First validate readiness, then one owned hosted research run and draft. Record the real workflow and its citations, including limitations, rather than staging invented company results. Publish the required repository and demo posts only when authorized.

## Suggested three-person division

- Backend owner: provider health, worker, budgets, recovery and evidence acceptance.
- Product/frontend owner: account flows, responsive layout, result and outreach usability.
- Release/demo owner: environment setup, hosted checks, README links and video preparation.

## Scope decisions retained

Use the existing Next.js Node backend and shared TypeScript worker. Olostep remains central. No additional infrastructure is needed for the current MVP. The original larger proposal for an independent multi-source verification engine and knowledge graph is deferred, not marked complete. No automatic sending, CRM, payment system, or new marketing pages are planned in this release.
