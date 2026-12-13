# Project command reference

Run commands from the repository root. This inventory matches `package.json` on December 13, 2026. Replace `<run-id>` and `<registered-email>` with actual values, omitting angle brackets. Scripts load local environment files; hosted environment variables take precedence.

## Install and configuration

| Command                      | Purpose                                                  | Side effects / requirements                                                                  |
| ---------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `npm ci`                     | Install exactly from the lockfile                        | Downloads packages; replaces `node_modules`; no provider calls                               |
| `cp .env.example .env.local` | Create local configuration                               | Only run if `.env.local` is absent; otherwise it overwrites credentials                      |
| `npm run check:config`       | Check required setting presence and MongoDB connectivity | Requires configured MongoDB; does not validate Olostep/Gemini credentials through live calls |
| `npm run db:init`            | Initialize research/auth indexes and admission guard     | Writes additive database/index state; preserves existing research                            |

## Web and worker processes

| Command                        | Purpose                                    | Notes                                                             |
| ------------------------------ | ------------------------------------------ | ----------------------------------------------------------------- |
| `npm run dev`                  | Next.js development server with webpack    | Binds `0.0.0.0`, normally port 3000; not the research worker      |
| `npm run dev -- --port 3001`   | Development server on another port         | Same behavior, alternate port                                     |
| `npm run worker:dev`           | Watching TypeScript worker                 | Processes real queued research; can spend credits                 |
| `npm run build`                | Optimized Next.js webpack production build | Creates `.next`; does not run the app/worker or initiate research |
| `npm run start`                | Serve the production build                 | Run build first; production auth cookies require HTTPS            |
| `npm run start -- --port 3100` | Production web server on a chosen port     | Useful with a local HTTPS proxy                                   |
| `npm run worker:start`         | Persistent non-watching research worker    | Separate process, shared database/config, real provider usage     |

Use Ctrl+C to stop a local process. Worker shutdown may leave saved partial research; interrupted runs are recovered rather than automatically resumed. Do not run the ordinary worker during the standalone live smoke check because they can race to claim the same run.

## Quality checks

| Command                             | Purpose                                                   | Dependencies and effects                                                                                        |
| ----------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`                 | TypeScript `tsc --noEmit`                                 | No provider requests                                                                                            |
| `npm test`                          | Unit/provider/API suites via Vitest                       | Mocked providers; integration suite runs separately                                                             |
| `npm run test:integration`          | Persistence/auth integration suite                        | Starts disposable MongoDB replica set; may download binary; needs local sockets; does not use configured app DB |
| `npm test -- tests/planner.test.ts` | Run one unit test file                                    | Substitute a unit/provider/API test filename                                                                    |
| `npm run format`                    | Prettier across configured source/tests/root config globs | Rewrites files; current script does not format Markdown                                                         |
| `npx prettier --check '*.md'`       | Check root Markdown formatting                            | Uses installed Prettier                                                                                         |

There is no `lint`, `seed`, `deploy`, `test:e2e`, password-reset or email-send npm script. Use [tests.md](tests.md) for browser/manual E2E steps.

## Live checks and diagnostics

| Command                                             | Purpose                                                          | API cost / mutation                                                                                          |
| --------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `npm run smoke:live -- --preflight`                 | Database/index preflight only                                    | Requires configured settings, creates no research run, makes no provider calls; indexes/guard may initialize |
| `npm run smoke:live`                                | Real one-company pipeline                                        | Creates/persists a run; at most 4 searches, 3 scrapes, 2 Gemini attempts                                     |
| `npm run smoke:live -- --limit 5`                   | Real up-to-five-company pipeline                                 | Creates/persists a run; at most 8 searches, 15 scrapes, 10 Gemini attempts                                   |
| `npm run smoke:live -- --limit 2`                   | Smaller real pipeline                                            | Accepts integer limit 1–5; budgets scale as `3+n`, `3n`, `2n`                                                |
| `npm run inspect:run -- <run-id>`                   | Safe saved status/operation summary                              | Read-only; no provider calls                                                                                 |
| `npm run audit:run -- <run-id>`                     | Structural evidence/scoring audit with excerpts for human review | Read-only; no provider calls; does not prove semantic support                                                |
| `npm run check:gemini -- <run-id>`                  | Reassess exactly one saved Olostep page                          | Up to two Gemini attempts on HTTP 503 within two minutes; no new Olostep calls; original run unchanged       |
| `npm run assign:run -- <run-id> <registered-email>` | Attach historical/CLI run to an existing account                 | Changes ownership only if unassigned/already same owner; no provider calls                                   |

`check:gemini` requires exactly one saved source and matching completed Olostep Search/Scrape provenance; it is not a general multi-page run retry. It does not save a replacement assessment or draft. Authentication, schema failures and timeouts are not retried by this diagnostic.

The smoke script performs its own run claim and execution, so it does not need the web server or ordinary worker. It emits progress and operation results, then checks completed status, evidence and all three provider operation types. Nonzero exit may still leave useful partial results. It creates ownerless research: assign the run to a registered account before opening it in the protected UI. Restart the ordinary worker afterward.

## Hosting commands

| Service        | Build                                   | Start                            |
| -------------- | --------------------------------------- | -------------------------------- |
| Vercel Next.js | `npm run build` (install `npm ci`)      | Platform-managed Next.js runtime |
| Render web     | `npm ci --include=dev && npm run build` | `npm run start -- --port $PORT`  |
| Render worker  | `npm ci --include=dev`                  | `npm run worker:start`           |

`$PORT` is supplied by Render in its start-command shell. Full environment and verification steps are in [deployment.md](deployment.md).
