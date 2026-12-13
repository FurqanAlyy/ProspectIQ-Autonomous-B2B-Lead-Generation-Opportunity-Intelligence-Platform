# Product and technical specification

Current implementation reference, updated December 13, 2026. This document distinguishes shipped MVP behavior from future proposals.

## PRD

**Problem:** B2B sellers spend time finding companies, checking whether they match their ICP, and locating a credible reason to approach them.

**Primary user:** A founder or sales researcher with an offering and a target customer profile.

**Core outcome:** A small, ranked shortlist with auditable fit explanations, available opportunity observations and drafts grounded in company-specific sources.

### Functional requirements implemented

1. Register/login and keep each account's research private.
2. Define offering, industry, geography (`serves` versus headquarters), service, mandatory criteria, preferences, exclusions, and 1–5 desired results.
3. Discover companies using Olostep and deduplicate domains.
4. Research company pages, evaluate the ICP, and adapt follow-up actions to evidence gaps.
5. Persist evidence, assessments, scores, decisions, provider operations and warnings.
6. Display ranked results, source excerpts, limitations and relevant actions.
7. Detect supported public developments, separating observations from opportunity hypotheses.
8. Generate and save email/LinkedIn drafts for qualified companies using valid personalization plans.

### Acceptance criteria

An authenticated user can submit an ICP, observe progress, refresh saved results, inspect company-owned citations and request a grounded draft. A second account cannot read or modify that research. Failures preserve saved results. Budgets and admission checks apply under concurrency. Empty results, unknown criteria and withheld drafts are valid outcomes; they must not be filled with invented information.

### Non-goals

No automatic messaging, CRM integration, pricing/billing system, knowledge graph, independent semantic claim verifier, multi-agent runtime, or unrestricted autonomous crawling. No email verification/password reset flow. Deployment instructions exist, but deployment is not yet completed.

## User and system workflow

```mermaid
flowchart TD
  Landing[Landing page] --> Signup[Signup or login]
  Signup --> Dashboard[Owner dashboard and ICP form]
  Dashboard --> Submit[Validate session, ICP and request key]
  Submit --> Admission[Transactional admission and queued run]
  Admission --> Claim[Worker atomically claims run]
  Claim --> Discover[Olostep discovery and domain deduplication]
  Discover --> Initial[Initial company pages and Gemini assessment]
  Initial --> Validate[Validate excerpts and merge assessments]
  Validate --> Planner{Useful evidence gap and budget?}
  Planner -->|Observed relevant URL| Scrape[Olostep scrape]
  Planner -->|Required gap without useful URL| Search[Same-domain Olostep search]
  Search --> Planner
  Scrape --> Assess[Assess new saved evidence]
  Assess --> Validate
  Planner -->|Stop| Save[Persist decisions, signals, scores and plan]
  Save --> Results[Owner reviews ranked results]
  Results --> Draft[Validate plan and assemble saved outreach draft]
```

Initial discovery and research remain bounded predefined steps; autonomy applies to follow-up decisions. The planner does not claim unlimited exploration or a general-purpose agent runtime.

## Architecture and responsibilities

| Layer         | Modules                            | Responsibility                                                               |
| ------------- | ---------------------------------- | ---------------------------------------------------------------------------- |
| Presentation  | `app/`, `components/`              | Landing/auth/dashboard and existing ICP/result cards                         |
| HTTP boundary | `app/api/`, `lib/api.ts`           | Schema validation, same-origin mutations, safe errors, private result access |
| Auth          | `lib/auth/`                        | Passwords, sessions, throttling, page guards and run ownership               |
| Persistence   | `lib/db/`                          | Mongo connection, indexes, admission, queue claims, recovery, result storage |
| Orchestration | `worker/index.ts`, `lib/pipeline/` | Worker loop, discovery, budgets, provider execution and retries              |
| Providers     | `lib/providers/`                   | Olostep/Gemini HTTP adapters and structured-output parsing                   |
| Qualification | `lib/qualification/`               | Provenance validation, geography guard, deterministic scores and merge logic |
| Intelligence  | `lib/intelligence/`                | Adaptive planner, signal validation and grounded draft composition           |
| Contracts     | `lib/contracts/`                   | Runtime schemas and shared TypeScript types                                  |
| Diagnostics   | `lib/diagnostics/`, `scripts/`     | Safe summaries, structural audits and live checks                            |

Next.js and the worker communicate through MongoDB; the browser never directly calls Olostep or Gemini. The worker has no HTTP listener. Use one worker instance for the MVP.

## Logical ERD

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : owns
  USERS o|--o{ RUNS : owns
  RUNS ||--o{ LEADS : contains
  RUNS ||--o{ SOURCES : records
  RUNS ||--o{ OPERATIONS : logs
  LEADS ||--o{ SOURCES : researched_from
  WORKERS ||--o{ RUNS : claims
  USERS {
    string _id PK
    string name
    string email UK
    string passwordHash
    string createdAt
  }
  SESSIONS {
    string _id PK "hashed token"
    string userId FK
    date expiresAt "TTL"
  }
  RUNS {
    string _id PK
    string ownerId FK "optional for legacy or CLI"
    string requestKey UK
    object icp
    string status
    object progress
    string workerId
    string heartbeatAt
  }
  LEADS {
    string _id PK
    string runId FK
    string canonicalDomain
    array assessments
    array evidence
    array researchDecisions "optional"
    array opportunities "optional"
    object outreachPlan "optional"
    object outreachDraft "optional"
  }
  SOURCES {
    string _id PK
    string runId FK
    string leadId FK
    string requestedUrl
    string content
    string contentHash
    string retrievedAt
    string providerRequestId
  }
  OPERATIONS {
    string _id PK
    string runId FK
    string provider
    string type
    string status
    string errorCode
  }
  WORKERS {
    string _id PK
    string heartbeatAt
  }
  ADMISSION {
    string _id PK "global"
    int revision
  }
  AUTH_LIMITS {
    string _id PK "hashed window key"
    int count
    date expiresAt "TTL"
  }
```

This is a logical relationship diagram, not MongoDB foreign-key enforcement. Evidence/decisions/signals/drafts are embedded in lead documents, not separate collections. `admission` serializes quota admission transactions; `auth_limits` atomically throttles authentication. Full source content stays server-side and is omitted from result responses. Old documents remain valid because intelligence and ownership additions are optional.

## Research bounds and recovery

For `n` requested companies (1–5), request caps are `3 + n` searches, `3 × n` scrapes and `2 × n` Gemini attempts. Maximums are 8/15/10; concurrent provider operations are capped at 3 and the run deadline is 240 seconds. Search timeout is 25 seconds, Scrape 60 seconds, Gemini 90 seconds, bounded by remaining run time.

Each company can use one follow-up search, three scrape attempts and two extraction attempts total; retries consume those allowances. Transient Gemini 503/timeouts allow at most one bounded retry with jitter when sufficient time remains. Authentication/schema errors are not retried. Failed operations remain recorded even when recovered.

Admission uses a MongoDB transaction updating the singleton guard before counting/inserting. At most three queued/running runs and the global rolling-day limit (default 20) are admitted. Request keys are idempotent only for the same owner and payload. Recovery finalizes stale running jobs after 90 seconds, preserving partial results. Queue expiry is 15 minutes with a healthy worker and 2 minutes otherwise. The health endpoint uses a stricter 30-second worker freshness threshold. Late worker updates are guarded against reviving finalized runs.

## Evidence and qualification

Industry and geography default to required, weight 2 each; when explicitly optional, each has weight 1. Service is weight 1 or weight 2 if required. Up to three preferences have weight 1; up to two exclusions have weight 0 and act as qualification gates. Positive supported weights determine the score; unknowns remain in the denominator. A mandatory contradiction or supported exclusion yields `excluded`; unresolved required/exclusion assessments yield `needs_review`; otherwise a score of at least 70 yields `match`, and a lower score yields `low_fit`. The scoring implementation is authoritative for all edge cases.

Excerpts must exist in saved source content and pass source identity, company/run association, hash and domain checks. Explanations use validated excerpts rather than uncited model elaborations. Geography has an additional conservative English-language guard. Conflicting assessment evidence is retained through merges. These checks establish provenance, not universal semantic entailment or independently verified truth.

## Opportunities and outreach

See [intelligencePlan.md](intelligencePlan.md) for details. Signal descriptions are exact observations with references; inferred opportunities and approaches remain conditional. Event dates/freshness are not automatically established by retrieval dates.

Gemini optionally selects one short exact excerpt and enumerated outreach intents during existing extraction. The on-demand draft endpoint rechecks qualification and evidence, then composes constrained email and LinkedIn messages with offering, rationale and references. No extra model call occurs at draft generation. A conditional Mongo update saves one draft under concurrent requests. Insufficient evidence produces a limitation rather than a fabricated message.

## Pages and HTTP contracts

| Route                                       | Access and behavior                                                                   |
| ------------------------------------------- | ------------------------------------------------------------------------------------- |
| `/`                                         | Public product landing                                                                |
| `/login`, `/signup`                         | Real account forms; signed-in users redirect to dashboard                             |
| `/dashboard`                                | Authenticated ICP workspace, latest 20 owned runs                                     |
| `/runs/:id`                                 | Authenticated owner-only results                                                      |
| `POST /api/auth/signup`                     | Validates name/email/password, creates account/session; 201                           |
| `POST /api/auth/login`                      | Validates credentials, rotates session; 200 or 401                                    |
| `POST /api/auth/logout`                     | Revokes session and clears cookie                                                     |
| `POST /api/runs`                            | Authenticated; queues valid ICP (202), identical repeat (200), conflict (409)         |
| `GET /api/runs/:id`                         | Owner-only saved run, results, display sources and operations                         |
| `GET /api/runs/:id/leads/:leadId`           | Owner-only company detail                                                             |
| `POST /api/runs/:id/leads/:leadId/outreach` | Owner-only; terminal research; newly saved draft 201, cached 200, active research 409 |
| `GET /api/health`                           | Public safe readiness flags; ready 200, otherwise 503                                 |

Protected APIs reject missing sessions with 401 and inaccessible runs with 404. Invalid input, origin restrictions, authentication throttles, admission limits and provider errors retain appropriate safe errors. Do not treat every non-200 as the same failure.

## Authentication boundary

Passwords use random-salt scrypt. Session cookies contain random opaque tokens; MongoDB stores SHA-256 token hashes and seven-day expiry. Cookies are HttpOnly, SameSite=Lax, Secure in production. Expiry is checked on reads even before TTL cleanup. Unique email indexes and global/account authentication throttles are initialized lazily or by `db:init`. No browser-supplied owner ID is trusted.

## Verification and release

Latest checks: 120 unit/provider/API tests, 11 MongoDB integration tests, TypeScript and production build passed. Fresh live intelligence/outreach testing and browser responsiveness/auth acceptance remain pending. Follow [tests.md](tests.md), then [deployment.md](deployment.md). Do not interpret historical successful runs as proof of all later features.
