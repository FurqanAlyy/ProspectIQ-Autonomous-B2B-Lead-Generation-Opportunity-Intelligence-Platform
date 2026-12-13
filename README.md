# ProspectIQ

**Evidence before outreach.**

ProspectIQ is an Olostep-powered B2B prospecting and research workspace. It turns an Ideal Customer Profile (ICP) into a ranked, source-backed company shortlist, separates observed opportunity signals from conditional sales hypotheses, and prepares grounded email and LinkedIn outreach drafts for human review.

Built for the Agents at Work (Olostep) hackathon (December 12–13, 2026) around a core principle: **every qualification claim, opportunity signal, and outreach angle must trace back to validated live web evidence—or clearly report what is unknown.**

---

## Table of Contents

- [Key Capabilities](#key-capabilities)
- [Architecture & Stack](#architecture--stack)
- [Research Budgets, Admission & Recovery](#research-budgets-admission--recovery)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Pages & HTTP API](#pages--http-api)
- [MongoDB Collections](#mongodb-collections)
- [Scripts & Commands](#scripts--commands)
- [Testing & Quality Checks](#testing--quality-checks)
- [Deployment Overview](#deployment-overview)
- [Known Boundaries & Non-Goals](#known-boundaries--non-goals)
- [Documentation Index](#documentation-index)

---

## Key Capabilities

- **Structured ICP Definition**: Specify your offering, target industry, geography (`serves` vs. headquarters), service requirements, up to 3 weighted preferences, up to 2 exclusions, and 1–5 target companies.
- **Olostep Live Discovery & Research**: Uses Olostep Search for company discovery with domain deduplication and Olostep Scrape for primary website research. No alternate search provider or fabricated live results.
- **Adaptive Follow-Up Planner**: Evaluates missing criteria after initial research, prioritizes unresolved required criteria over optional preferences, inspects unseen observed URLs before issuing same-domain searches, and persists every decision and stopping reason on `lead.researchDecisions`.
- **Deterministic Qualification & Provenance Checks**:
  - Checks exact excerpts against saved source content, source/run/lead association, content hashes, Olostep provenance, and company domains.
  - Applies a conservative English-language geography guard.
  - Computes deterministic fit scores and statuses (`match` >= 70, `low_fit` < 70, `needs_review` for unresolved required/exclusion criteria, `excluded` for supported exclusions or mandatory contradictions). Fit measures supported ICP alignment—not buying intent.
- **Evidence-Backed Opportunity Signals**: Extracts up to 5 validated observations per company across hiring, expansion, new product/service, technology adoption, partnership, and announcement categories—keeping cited facts strictly separate from conditional opportunity ideas.
- **Grounded Outreach Drafts**: Generates email and LinkedIn connection/follow-up drafts on demand using a Gemini-selected, evidence-validated personalization plan. Only confirmed matches with valid grounding receive personalized drafts; insufficient evidence saves an explicit limitation. Nothing is sent automatically.
- **Private Multi-User Workspace**: Salted `scrypt` password hashing, opaque 32-byte session tokens stored as SHA-256 hashes in MongoDB, `HttpOnly` / `SameSite=Lax` cookies (`Secure` in production), owner-isolated runs and leads, and MongoDB-backed auth rate limiting.

---

## Architecture & Stack

```mermaid
flowchart LR
  User --> Web[Next.js UI & API]
  Web --> DB[(MongoDB Replica Set / Atlas)]
  Worker[Standalone Node.js Worker] <--> DB
  Worker --> Olostep[Olostep Search & Scrape]
  Worker --> Gemini[Gemini Structured Extraction]
  Worker --> Qual[Provenance Checks & Deterministic Scoring]
  Qual --> DB
  Web --> Drafts[Validated Outreach Draft Assembly]
```

Next.js and the research worker communicate strictly through MongoDB; the browser never calls Olostep or Gemini directly, and saved full source content stays server-side.

| Layer              | Location                           | Responsibility                                                                              |
| ------------------ | ---------------------------------- | ------------------------------------------------------------------------------------------- |
| **Presentation**   | `app/`, `components/`              | Landing page, auth flows, dashboard, ICP form, ranked results, outreach panel               |
| **HTTP Boundary**  | `app/api/`, `lib/api.ts`           | Request validation, same-origin mutation checks, safe error mapping, owner-scoped responses |
| **Authentication** | `lib/auth/`                        | Scrypt hashing, opaque sessions, throttling, page/API ownership guards                      |
| **Persistence**    | `lib/db/`                          | MongoDB connection, indexes, transactional admission, queue claims, stale-run recovery      |
| **Orchestration**  | `worker/index.ts`, `lib/pipeline/` | Single-worker polling loop, discovery, bounded execution, retries                           |
| **Providers**      | `lib/providers/`                   | Olostep Search/Scrape and Gemini HTTP adapters with structured output parsing               |
| **Qualification**  | `lib/qualification/`               | Excerpt/hash/domain provenance validation, geography guard, deterministic scoring & merge   |
| **Intelligence**   | `lib/intelligence/`                | Adaptive follow-up planner, signal validation, grounded outreach draft composition          |
| **Contracts**      | `lib/contracts/`                   | Runtime Zod schemas and shared TypeScript types                                             |
| **Diagnostics**    | `lib/diagnostics/`, `scripts/`     | Config verification, DB init, live smoke runner, read-only run inspection & audits          |

**Tech Stack:** Next.js 16.5.1 (App Router, Webpack), React 19, TypeScript, CSS with Tailwind tooling, MongoDB Node.js driver, Zod, Olostep REST API, Gemini API, Vitest, and `mongodb-memory-server`.

---

## Research Budgets, Admission & Recovery

Every run enforces hard provider, concurrency, and time limits:

- **Global Run Caps** (for `n` requested companies, `1–5`):
  - Searches: `3 + n` (max `8`)
  - Scrapes: `3 × n` (max `15`)
  - Gemini attempts: `2 × n` (max `10`)
  - Concurrent provider operations: max `3` (Gemini calls within a run execute serially)
  - Total run deadline: `240` seconds
- **Per-Company Caps**: At most `1` follow-up search, `3` scrape attempts, and `2` Gemini attempts (including retries).
- **Request Timeouts & Retries**: Search `25s`, Scrape `60s`, Gemini `90s` (bounded by remaining run time). Transient Gemini `503`/timeouts allow at most one bounded retry with jitter; HTTP `429` pauses further Gemini calls in that run while preserving saved sources/assessments.
- **Transactional Admission**: `createRun` updates singleton `admission._id = "global"` inside a MongoDB transaction, capping global concurrency at `3` queued/running runs and `MAX_RUNS_PER_DAY` (default `20`) rolling-day runs.
- **Worker Heartbeat & Recovery**: The worker emits a heartbeat every `10s`. `/api/health` requires a heartbeat within `30s`. Runs abandoned for `90s` finalize as `partial` (if leads were saved) or `failed`; queued runs expire after `15m` with a healthy worker or `2m` without one.

---

## Getting Started

### Prerequisites

- **Node.js `>=22.0.0`** (Node 24 recommended consistently across local and hosted environments)
- **MongoDB Atlas** or a **MongoDB replica set** (required for admission transactions)
- **Olostep API key** (regular **Default** dashboard key, not an MCP OAuth credential)
- **Gemini API key** with access to a structured-output-capable model

### Local Setup

1. **Install dependencies:**

   ```bash
   npm ci
   ```

2. **Create local environment config** (only if `.env.local` does not already exist):

   ```bash
   cp .env.example .env.local
   ```

   Populate the values in `.env.local` (never commit secrets).

3. **Verify configuration and initialize database indexes:**

   ```bash
   npm run check:config
   npm run db:init
   ```

4. **Start both the web server and the research worker** in separate terminals:

   ```bash
   # Terminal 1 — Next.js web UI & API
   npm run dev

   # Terminal 2 — Background research worker
   npm run worker:dev
   ```

5. **Open the app:**
   - Visit `http://localhost:3000`
   - Register an account at `/signup` (12–128 character password)
   - Submit an ICP from `/dashboard` (includes a built-in **Use example** preset)
   - Verify readiness at `http://localhost:3000/api/health` (`ready`, `configured`, `database`, and `worker` all `true`)

> **Assigning CLI or historical runs:** Runs created via CLI scripts (such as `smoke:live`) are ownerless and hidden from the UI until explicitly assigned:
>
> ```bash
> npm run assign:run -- <run-id> <registered-email>
> ```

---

## Environment Variables

Keep all variables server-side only (never use `NEXT_PUBLIC_` prefixes).

| Variable           | Required | Description                                                       |
| ------------------ | -------- | ----------------------------------------------------------------- |
| `MONGODB_URI`      | Yes      | MongoDB Atlas or replica-set connection URI                       |
| `MONGODB_DB`       | No       | Target database name (defaults to `lead_finder`)                  |
| `OLOSTEP_API_KEY`  | Yes      | Olostep Search & Scrape API key                                   |
| `GEMINI_API_KEY`   | Yes      | Google Gemini API key                                             |
| `GEMINI_MODEL`     | Yes      | Accessible Gemini model name (without `models/` prefix or URL)    |
| `MAX_RUNS_PER_DAY` | No       | Global rolling-day admission cap (default `20`, integer `1–1000`) |

---

## Pages & HTTP API

| Route                                       | Access & Behavior                                                                                             |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `/`                                         | Public product landing page                                                                                   |
| `/login`, `/signup`                         | Account login and registration (authenticated users redirect to `/dashboard`)                                 |
| `/dashboard`                                | Authenticated ICP workspace and latest 20 owned runs                                                          |
| `/runs/:id`                                 | Authenticated owner-only research run view                                                                    |
| `GET /api/health`                           | Public safe readiness flags (`200` when ready, `503` otherwise)                                               |
| `POST /api/auth/signup`                     | Creates user & session (`201`)                                                                                |
| `POST /api/auth/login`                      | Validates credentials & rotates session (`200` or `401`)                                                      |
| `POST /api/auth/logout`                     | Revokes session and clears session cookie                                                                     |
| `POST /api/runs`                            | Authenticated; queues valid ICP (`202`), repeats idempotent key (`200`), or conflicts (`409`)                 |
| `GET /api/runs/:id`                         | Owner-only run details, ranked leads, public source projections, and operations                               |
| `GET /api/runs/:id/leads/:leadId`           | Owner-only company detail                                                                                     |
| `POST /api/runs/:id/leads/:leadId/outreach` | Owner-only; generates/caches grounded drafts on terminal runs (`201` created, `200` cached, `409` active run) |

---

## MongoDB Collections

- **Research:** `runs`, `leads`, `sources`, `operations`, `admission`, `workers`
- **Authentication:** `users`, `sessions`, `auth_limits`

Full scraped page text (`sources.content`) and `contentHash` remain server-side and are omitted from public run/lead API responses. Optional intelligence fields (`researchDecisions`, `opportunities`, `outreachPlan`, `outreachDraft`) and `runs.ownerId` preserve backward compatibility with historical documents.

---

## Scripts & Commands

### Web & Worker

| Command                | Purpose                                                                 |
| ---------------------- | ----------------------------------------------------------------------- |
| `npm run dev`          | Start Next.js development server (`0.0.0.0:3000`)                       |
| `npm run worker:dev`   | Start watching research worker (`tsx`)                                  |
| `npm run build`        | Build production Next.js bundle                                         |
| `npm run start`        | Serve production web build (`HTTPS` required for `Secure` auth cookies) |
| `npm run worker:start` | Start persistent production worker                                      |

### Quality & Formatting

| Command                    | Purpose                                                                   |
| -------------------------- | ------------------------------------------------------------------------- |
| `npm run typecheck`        | Run `tsc --noEmit`                                                        |
| `npm test`                 | Run Vitest unit, provider, and API test suites (mocked providers)         |
| `npm run test:integration` | Run MongoDB persistence & auth integration suite (disposable replica set) |
| `npm run format`           | Run Prettier across code, tests, and config files                         |

### Live Smoke & Diagnostics

Stop the ordinary worker before running `smoke:live` so it does not race to claim the smoke run.

| Command                                  | Purpose                                                                              |
| ---------------------------------------- | ------------------------------------------------------------------------------------ |
| `npm run check:config`                   | Validate required env vars and MongoDB connectivity (no provider calls)              |
| `npm run db:init`                        | Idempotently create MongoDB indexes and admission guard                              |
| `npm run smoke:live -- --preflight`      | Check DB/index preflight without spending credits                                    |
| `npm run smoke:live`                     | Run a real 1-company research pipeline (spends Olostep/Gemini credits)               |
| `npm run smoke:live -- --limit 5`        | Run a real up-to-5-company pipeline (`--limit 1..5`)                                 |
| `npm run inspect:run -- <run-id>`        | Print safe saved status and operation summary (read-only)                            |
| `npm run audit:run -- <run-id>`          | Print structural evidence/scoring audit with excerpts (read-only)                    |
| `npm run check:gemini -- <run-id>`       | Reassess a single saved Olostep page with Gemini (up to 2 attempts; read-only to DB) |
| `npm run assign:run -- <run-id> <email>` | Assign an ownerless/CLI run to a registered user                                     |

---

## Testing & Quality Checks

Run the automated checks:

```bash
npm run typecheck
npm test
npm run build
npm run test:integration
```

- **Unit, provider & API suites (`npm test`)**: Covers request validation, provider parsing/retries, research budgets, adaptive planner (`planner.test.ts`), signal validation (`signals.test.ts`), outreach grounding (`outreach.test.ts`, `outreach-api.test.ts`), evidence quality & geography guard (`evidence-quality.test.ts`), auth (`auth.test.ts`, `auth-api.test.ts`), and diagnostics (`15` test files, `122` tests passing).
- **Integration suite (`npm run test:integration`)**: Uses `mongodb-memory-server` to spin up an isolated single-node replica set (requires local sockets and binary execution permissions; does not touch `.env.local`'s database).
- **Manual & Browser Acceptance**: Step-by-step live provider, two-account isolation, responsive layout, and recovery test plans are documented in [Docs/tests.md](Docs/tests.md).

---

## Deployment Overview

Because `worker/index.ts` is a persistent queue-polling process rather than an HTTP handler, deploy **both** the Next.js web app and **one** persistent worker sharing the same MongoDB Atlas database and environment variables:

- **Option A — Vercel + Render:** Next.js web app on Vercel + 1 Render Background Worker (`npm run worker:start`)
- **Option B — All Render:** Render Web Service (`npm run start -- --port $PORT`) + 1 Render Background Worker (`npm run worker:start`)

See [Docs/deployment.md](Docs/deployment.md) for full setup, Atlas configuration, HTTPS cookie notes, and operational checks.

---

## Known Boundaries & Non-Goals

- **No automatic sending or outreach automation:** Drafts are generated for human review only; no email sending or LinkedIn automation exists.
- **No CRM, billing, or user self-service recovery:** No CRM sync, payment system, email verification, or password reset flow is implemented.
- **No knowledge graph or universal claim verifier:** Excerpt checks verify exact source provenance and domain/hash integrity rather than independent multi-source semantic corroboration.
- **Conditional signals & fit scores:** Opportunity observations reflect public website text at retrieval time, not confirmed buying intent or guaranteed event freshness.

---

## Documentation Index

Detailed engineering, planning, testing, and operational documentation lives in `Docs/`:

| Document                                             | Description                                                                              |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| [Docs/readme.md](Docs/readme.md)                     | Concise product overview, limits, and hackathon submission checklist                     |
| [Docs/setup.md](Docs/setup.md)                       | Local prerequisites, environment setup, worker startup, and troubleshooting              |
| [Docs/documentation.md](Docs/documentation.md)       | Product requirements (PRD), system workflow, logical ERD, scoring rules, and API specs   |
| [Docs/systemDesign.md](Docs/systemDesign.md)         | Detailed system design, architecture invariants, state machines, and security boundaries |
| [Docs/intelligencePlan.md](Docs/intelligencePlan.md) | Implemented adaptive planner, opportunity signals, and grounded outreach scope           |
| [Docs/phasePlan.md](Docs/phasePlan.md)               | Implemented phases vs. release and acceptance gates                                      |
| [Docs/deployment.md](Docs/deployment.md)             | Vercel + Render and All-Render deployment instructions                                   |
| [Docs/tests.md](Docs/tests.md)                       | Automated test coverage and full manual acceptance checklist                             |
| [Docs/commands.md](Docs/commands.md)                 | Complete npm script reference, side effects, and credit usage                            |
| [Docs/gh.md](Docs/gh.md)                             | Git commit and repository publishing checklist                                           |
| [Docs/agent.md](Docs/agent.md)                       | Architectural handoff and invariants map for coding agents                               |
