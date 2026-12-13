# System Design — ProspectIQ

**Last updated: December 13, 2026.** Architecture and runtime design reference for ProspectIQ, verified against the current implementation.

---

## 1. Overview & Architectural Principles

ProspectIQ is an evidence-based B2B prospecting platform that turns an Ideal Customer Profile (ICP) into a ranked, source-backed shortlist of target companies, opportunity observations, and constrained outreach drafts.

The system is designed around six core architectural invariants:

1. **Mandatory Live-Web Provenance:** Every company discovery, page scrape, qualification claim, opportunity signal, and outreach personalization angle must trace back to saved Olostep source records (`sources` collection) and pass exact-excerpt, hash, and domain validation.
2. **Process Separation (Web vs. Worker):** Long-running, provider-bound research never executes inside Next.js request handlers. The Next.js application handles authentication, ICP admission, result reads, and deterministic draft composition, while a standalone Node.js worker (`worker/index.ts`) polls MongoDB and executes research pipelines.
3. **Hard Resource & Time Bounds:** Every run enforces strict global caps (`8` searches, `15` scrapes, `10` Gemini calls, `3` concurrent provider calls, `240s` deadline) and per-company caps (`1` follow-up search, `3` scrapes, `2` Gemini calls).
4. **Transactional Admission & Fencing:** Concurrent run submissions are serialized via a singleton MongoDB guard document (`admission._id = "global"`), and active worker writes are fenced by `workerId` and `status: "running"`.
5. **Fail-Closed & Partial Preservation:** Missing evidence yields `unknown` or `needs_review` rather than fabricated model claims. Worker interruptions or provider failures preserve already-saved leads and sources as `partial` runs.
6. **Strict Tenant & Secret Isolation:** Secrets (`OLOSTEP_API_KEY`, `GEMINI_API_KEY`, `MONGODB_URI`) and full scraped page contents (`sources.content`, `contentHash`) remain strictly server-side. All runs and leads are owner-scoped; unassigned historical/CLI runs return `404` in the UI/API until explicitly assigned.

---

## 2. High-Level Topology

```mermaid
flowchart TB
  subgraph Client["Browser Client"]
    UI["Landing / Auth / Dashboard / Run Views"]
  end

  subgraph Web["Next.js App Router (Node.js Runtime)"]
    Pages["Server Components (app/*)"]
    AuthAPI["/api/auth/[action]"]
    RunsAPI["/api/runs & /api/runs/[id]"]
    OutreachAPI["/api/runs/[id]/leads/[leadId]/outreach"]
    HealthAPI["/api/health"]
  end

  subgraph DB["MongoDB (Atlas / Replica Set)"]
    ResearchCols[("runs, leads, sources, operations, admission, workers")]
    AuthCols[("users, sessions, auth_limits")]
  end

  subgraph Worker["Standalone Worker (worker/index.ts)"]
    Poller["Queue Poller + Heartbeat Loop"]
    Pipeline["executeResearch (lib/pipeline/research.ts)"]
    Planner["planResearch (lib/intelligence/planner.ts)"]
    Qual["validateEvidence & score (lib/qualification/*)"]
  end

  subgraph Providers["External Providers"]
    Olostep["Olostep Search & Scrape API"]
    Gemini["Gemini Structured Extraction API"]
  end

  UI --> Pages
  UI --> AuthAPI
  UI --> RunsAPI
  UI --> OutreachAPI
  Pages --> AuthCols
  Pages --> ResearchCols
  AuthAPI --> AuthCols
  RunsAPI --> ResearchCols
  OutreachAPI --> ResearchCols
  HealthAPI --> ResearchCols

  Poller <--> ResearchCols
  Poller --> Pipeline
  Pipeline --> Planner
  Pipeline --> Qual
  Pipeline --> Olostep
  Pipeline --> Gemini
```

### Process Communication Model

- **No HTTP/RPC between Web and Worker:** The web server and worker share only MongoDB. Neither exposes an internal endpoint to the other, eliminating worker public URLs, webhook secrets, or Redis/broker dependencies for the MVP.
- **Single-Worker Assumption:** The architecture expects **one** active `worker/index.ts` instance. It claims and executes one queued run at a time (`while (!shutdown.signal.aborted)`), polling every `1.5s` when idle (`3s` after loop errors).

---

## 3. Request Admission & Concurrency Control

Run creation (`POST /api/runs`) is guarded by multi-layer validation and a MongoDB snapshot transaction in `createRun` (`lib/db/repository.ts`):

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant API as POST /api/runs
  participant DB as MongoDB Transaction
  participant Guard as admission._id="global"
  participant Runs as runs collection

  User->>API: POST { requestKey, icp }
  API->>API: sameOrigin() + boundedBody() + createRunSchema.safeParse()
  API->>API: missingConfiguration() + requestUser()
  API->>DB: recoverAbandonedRuns() then startSession().withTransaction()
  DB->>Guard: updateOne({ _id: "global" }, { $inc: { revision: 1 } })
  alt matchedCount !== 1
    DB-->>API: 503 ADMISSION_UNAVAILABLE (db:init required)
  end
  DB->>Runs: findOne({ requestKey })
  alt existing & matching payloadHash & ownerId
    DB-->>API: 200 { id, status } (idempotent replay)
  else existing & mismatched payloadHash or ownerId
    DB-->>API: 409 REQUEST_KEY_CONFLICT
  end
  DB->>Runs: countDocuments({ status: { $in: ["queued", "running"] } }) >= 3
  alt queue full
    DB-->>API: 429 QUEUE_FULL
  end
  DB->>Runs: countDocuments({ createdAt: { $gte: 24h ago } }) >= MAX_RUNS_PER_DAY
  alt daily cap reached
    DB-->>API: 429 DAILY_LIMIT
  end
  DB->>Runs: insertOne(RunRecord status="queued")
  DB-->>API: 202 { id, status: "queued" }
```

### Admission Design Details

- **Serialization Lock:** Updating `admission._id = "global"` at the start of every transaction forces MongoDB write-conflict serialization across concurrent `POST /api/runs` requests, preventing TOCTOU races where two simultaneous requests both pass the count check.
- **Idempotency:** Clients generate a UUID `requestKey`. `createRunInTransaction` hashes the normalized ICP JSON (`SHA-256` into `payloadHash`). Replaying the same `requestKey` with the same `payloadHash` and `ownerId` returns `200` with the existing run; reusing a `requestKey` across payloads or users fails with `409`.
- **Quota Limits:** Global concurrency is capped at `3` queued/running runs. Rolling 24-hour admission defaults to `20` (`MAX_RUNS_PER_DAY`, validated integer `1–1000`).
- **Replica-Set Requirement:** Snapshot transactions (`readConcern: "snapshot"`, `writeConcern: "majority"`, `maxCommitTimeMS: 10000`) require MongoDB Atlas or a replica set. Standalone MongoDB error code `20` is surfaced cleanly as `503 MONGODB_TRANSACTIONS_REQUIRED`.

---

## 4. Research Pipeline & Adaptive Execution

Once `claimRun(workerId)` atomically transitions the oldest `queued` run to `running` (`stage: "discovering"`), `executeResearch` (`lib/pipeline/research.ts`) runs under a `240,000 ms` `AbortSignal.timeout` combined with the worker's shutdown `AbortSignal`.

### Run & Stage Lifecycle

```mermaid
stateDiagram-v2
  [*] --> queued: createRun()
  queued --> running: claimRun(workerId) [stage=discovering]
  queued --> failed: queue expiry (15m w/ healthy worker, 2m w/o)
  running --> completed: 0 company/provider failures & !aborted
  running --> partial: failure or timeout with >=1 researched lead
  running --> failed: failure or timeout with 0 researched leads
```

Inside `running`:

1. **`discovering`**: Fires `3` parallel Olostep search queries (`discoveryQueries(run.icp)`) via the bounded `operation()` wrapper.
2. **Domain Deduplication & Selection (`groupCandidates`)**: Filters links through `publicUrl` and `candidateDomain` (rejecting IP literals, private/local hosts, non-standard ports, auth credentials, and directory domains like `linkedin.com`, `clutch.co`, `crunchbase.com`, `wikipedia.org`, etc.), deduplicates by registrable domain, and selects up to `icp.resultLimit ?? 5` candidates.
3. **`researching`**: Processes selected candidates concurrently via `Promise.allSettled`, bounded by shared execution controls.
4. **`finalizing`**: Computes terminal status (`completed`, `partial`, or `failed`), saves deduplicated warnings, and writes `finishedAt`.

### Shared Concurrency, Budgets & Provider Controls

| Control Mechanism                       | Scope                 | Limit / Behavior                                                                                                                                               |
| --------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Provider Semaphore**                  | Per run               | Max `3` concurrent `operation()` calls (`olostep` or `gemini`)                                                                                                 |
| **Search Budget**                       | Per run / per company | Global cap `8` (planner budget `3 + n`); max `1` follow-up search per company; `25s` timeout                                                                   |
| **Scrape Budget**                       | Per run / per company | Global cap `15` (planner budget `3n`); max `3` scrapes per company (`15,000` char stored slice); `60s` timeout                                                 |
| **Gemini Budget**                       | Per run / per company | Global cap `10` (planner budget `2n`); max `2` assessments per company; `90s` timeout                                                                          |
| **Serial Model Queue (`modelRequest`)** | Per run               | Gemini calls within a run execute serially to prevent burst quota exhaustion                                                                                   |
| **429 Circuit Breaker**                 | Per run               | Any `PROVIDER_HTTP_429` sets `modelRateLimited = true`, halting further Gemini calls in that run while preserving saved sources and assessments                |
| **Bounded Retry**                       | Per assessment        | Transient Gemini `503` or timeout allows at most `1` retry with `1–2s` jitter (`retryDelay`), only if `Date.now() + 90_000 + 2000 <= expiresAt` and caps allow |

### Adaptive Follow-Up Planner (`planResearch`)

After scraping up to `2` initial pages and running an initial Gemini assessment, each company enters a bounded follow-up loop (`step = 0..5`):

```mermaid
flowchart TD
  Start([planResearch state]) --> G1{steps >= 5 or remainingMs < 92s or extractions >= 2 or extractBudget < 1?}
  G1 -->|Yes| Stop([action: stop])
  G1 -->|No| G2{qualification == excluded?}
  G2 -->|Yes| Stop
  G2 -->|No| Unresolved[Find unknown/conflicting criteria; prioritize required over optional]
  Unresolved --> G3{newEvidence == true?}
  G3 -->|Yes| Assess([action: assess])
  G3 -->|No| G4{Any unresolved targets?}
  G4 -->|No| Stop
  G4 -->|Yes| G5{scrapes >= 3 or scrapeBudget < 1?}
  G5 -->|Yes| Stop
  G5 -->|No| Cand[Score unseen same-domain URLs by criterion keywords]
  Cand --> G6{Candidate exists and relevance > 0 or searches > 0?}
  G6 -->|Yes| Scrape([action: scrape target])
  G6 -->|No| G7{Required gaps remain and searches < 1 and searchBudget >= 1?}
  G7 -->|Yes| Search([action: search site:domain ...])
  G7 -->|No| Stop
```

- **Priority Rule:** Unresolved required criteria always take precedence over optional preferences. Optional gaps **never** trigger paid follow-up searches—they only reuse already-observed relevant URLs.
- **Audit Trail:** Every planner choice (`action`, `reason`, `target`, `criterionIds`, `at`, `status`, `errorCode`) is persisted in `lead.researchDecisions`.

---

## 5. Evidence Validation, Qualification & Ranking

Gemini outputs are treated as untrusted structured proposals validated deterministically in `lib/qualification/index.ts` and `lib/qualification/geography.ts`:

### Provenance & Quality Checks (`validateEvidence`)

For each normalized criterion (`normalizeCriteria(icp)`):

1. **Cardinality Check:** Exactly one assessment entry must exist for the `criterionId`; missing or duplicate entries fall back to `unknown`.
2. **Exact Excerpt Check (`includesExcerpt`):** Normalized whitespace quote must be `>= 10` characters and appear verbatim as a substring in `source.content`.
3. **Association Check:** The referenced `sourceId` must exist in the company's saved sources with matching `runId` and `leadId`.
4. **Conflict Cardinality:** A `conflicting` status requires at least `2` distinct validated quotes.
5. **Conservative Geography Guard (`explicitGeography`):** For `supported` geography assessments, bare office addresses, footer country labels, or phone numbers are rejected unless explicit HQ or service-area phrasing is present.
6. **No Model Embellishments:** Published criterion explanations are templated directly from validated excerpts rather than free-form model prose.
7. **Conservative Merge (`mergeValidated`):** When follow-up reassessment runs, previously verified evidence is retained and conflicting statuses across passes merge into `conflicting` rather than silently overwriting.

### Deterministic Scoring & Qualification (`score`)

Criterion weights assigned by `normalizeCriteria`:

- **Industry / Geography:** `weight = 2` (`required = true` by default; `weight = 1` if explicitly marked optional).
- **Service:** `weight = 2` if `serviceRequired`, else `weight = 1` (omitted if blank).
- **Preferences (max 3):** `weight = 1`, `required = false`.
- **Exclusions (max 2):** `weight = 0`, `kind = "exclusion"`, `required = true`.

Formulas (over non-exclusion criteria where `total = sum(weight)`):

- `fitScore = round(100 * supportedWeight / total)` (unknowns stay in the denominator).
- `evidenceCoverage = round(100 * (supportedWeight + contradictedWeight) / total)`.
- **Qualification Gate:**
  - `excluded`: Any required criterion is `contradicted` OR any exclusion criterion is `supported`.
  - `needs_review`: Any required or exclusion criterion is `unknown` or `conflicting` (or `total === 0`).
  - `match`: Otherwise, if `fitScore >= 70`.
  - `low_fit`: Otherwise (`fitScore < 70`).

Results are ranked deterministically by `compareLeads`: qualification tier (`match` > `needs_review` > `low_fit` > `excluded`), then `fitScore` descending, then `evidenceCoverage` descending, then `canonicalDomain` ascending.

---

## 6. Intelligence Layer: Opportunity Signals & Outreach

Both intelligence features piggyback on the existing Gemini extraction call (`extractionSchema`), requiring **zero** additional Gemini requests at signal extraction or draft generation time.

### Opportunity Signals (`lib/intelligence/signals.ts`)

- Gemini proposes up to `5` `signals` (`hiring`, `expansion`, `new_product_service`, `technology_adoption`, `partnership`, `announcement`).
- `detectSignals` verifies `sourceId` ownership (`runId`, `leadId`), `provider === "olostep"`, valid `providerRequestId`, matching `canonicalDomain`, valid `retrievedAt`, `SHA-256(source.content) === source.contentHash`, `includesExcerpt(source.content, excerpt)`, plus conservative category keyword and negation checks.
- Accepted signals store `interpretation: "hypothesis_not_confirmed_need"` and `verification: "excerpt_and_provenance_validated"`, keeping the exact quoted observation separated from conditional `potentialOpportunity` and `suggestedApproach` text.

### Grounded Outreach Drafts (`lib/intelligence/outreach.ts`)

- During assessment, Gemini may propose `1` `outreach` plan (`sourceId`, `excerpt`, enumerated `subject` intent, enumerated `invitation` intent).
- `outreachGrounding` requires the plan's excerpt to match an existing verified `supported` criterion evidence item **or** a validated `OpportunitySignal` on that same company and Olostep source.
- On `POST /api/runs/:id/leads/:leadId/outreach`:
  1. Verifies same-origin request, active user session, and run ownership.
  2. Requires terminal run status (`completed`, `partial`, or `failed`; returns `409` if queued/running).
  3. Re-evaluates `score()` and `outreachGrounding()` server-side. If the lead is not a `match` or lacks grounded plan evidence, returns a `status: "withheld"` draft explaining the limitation.
  4. Otherwise composes templated email and LinkedIn drafts (`composeOutreach`) using only the verified observation, the seller's ICP offering, and fixed invitation phrasing.
  5. Persists `lead.outreachDraft` atomically via `updateOne({ _id: leadId, runId, outreachDraft: { $exists: false } }, { $set: { outreachDraft: draft } })`, ensuring concurrent requests produce at most one saved draft (`201` on creation, `200` on cached replay).

---

## 7. Data Architecture & Persistence

### Collections & Indexes

| Collection        | Key Fields & Purpose                                                                                                                                                                                                           | Indexes                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| **`runs`**        | `_id`, `requestKey`, `payloadHash`, `ownerId?`, `icp`, `criteria`, `status`, `stage`, `progress`, `workerId`, `heartbeatAt`, `warnings`, `error`                                                                               | `requestKey` (unique), `(status, createdAt)`, `(ownerId, createdAt desc)` |
| **`leads`**       | `_id`, `runId`, `canonicalDomain`, `displayName`, `website`, `qualification`, `fitScore`, `evidenceCoverage`, `assessments`, `evidence`, `researchDecisions?`, `opportunities?`, `outreachPlan?`, `outreachDraft?`, `warnings` | `(runId, canonicalDomain)` (unique)                                       |
| **`sources`**     | `_id`, `runId`, `leadId`, `provider`, `requestedUrl`, `title`, `content` (max 15k chars), `contentHash` (SHA-256), `providerRequestId`, `retrievedAt`, `truncated`                                                             | `(leadId, requestedUrl)` (unique), `runId`                                |
| **`operations`**  | `_id`, `runId`, `leadId?`, `companyDomain?`, `provider`, `type`, `purpose`, `status`, `startedAt`, `finishedAt`, `providerRequestId?`, `errorCode?`                                                                            | `(runId, startedAt)`                                                      |
| **`admission`**   | Singleton `_id: "global"`, `revision` counter for transaction serialization                                                                                                                                                    | `_id` (default)                                                           |
| **`workers`**     | `_id` (`workerId`), `heartbeatAt` ISO timestamp                                                                                                                                                                                | `_id` (default)                                                           |
| **`users`**       | `_id`, `name`, `email` (normalized lowercase), `passwordHash` (`scrypt:<salt>:<hash>`), `createdAt`                                                                                                                            | `email` (unique)                                                          |
| **`sessions`**    | `_id` (SHA-256 of 32-byte hex token), `userId`, `expiresAt`                                                                                                                                                                    | `expiresAt` (`expireAfterSeconds: 0` TTL)                                 |
| **`auth_limits`** | `_id` (SHA-256 of bucketed global/account key), `count`, `expiresAt`                                                                                                                                                           | `expiresAt` (`expireAfterSeconds: 0` TTL)                                 |

### Projection & Compatibility Invariants

- **Server-Only Source Body:** `getRunView` queries `sources` with `{ projection: { content: 0, contentHash: 0 } }` and strips `requestKey`, `payloadHash`, and `workerId` from `run` before returning JSON to the client.
- **Additive Schema Evolution:** `ownerId`, `researchDecisions`, `opportunities`, `outreachPlan`, and `outreachDraft` are optional fields. Legacy documents remain readable without migrations.

---

## 8. Authentication, Security & Isolation

- **Password Storage:** `scrypt` (`N: 32768, r: 8, p: 1`, `maxmem: 64 MiB`) with random 16-byte hex salt and constant-time `timingSafeEqual` verification. Minimum password length at signup is `12` characters (`max 128`); login executes a dummy `scrypt` derivation on unknown emails to mitigate timing side-channels.
- **Session Management:** Opaque 32-byte random hex tokens stored in cookie `lf_session` (`HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` when `NODE_ENV === "production"`, `7`-day expiry). MongoDB stores only `SHA-256(token)`. Read paths enforce `expiresAt > new Date()` prior to TTL cleanup; login/signup rotates any existing session cookie and logout deletes the session document.
- **Rate Limiting (`auth_limits`):** Global limits (`20` signups/min, `100` logins/min) and per-account limit (`10` attempts per `15` min) enforced atomically via `findOneAndUpdate`.
- **Owner Isolation:** User identity is derived exclusively server-side from `lf_session` (`requestUser` / `pageUser`). Protected routes (`GET /api/runs/:id`, `GET /api/runs/:id/leads/:leadId`, `POST /api/runs/:id/leads/:leadId/outreach`, `/runs/:id`) return `401` (or redirect to `/login` for pages) when unauthenticated, and `404` when `run.ownerId !== user._id` (including ownerless CLI/historical runs).
- **CSRF / Same-Origin Guard:** All state-changing API routes (`POST /api/auth/[action]`, `POST /api/runs`, `POST /api/runs/:id/leads/:leadId/outreach`) call `sameOrigin(request)` to verify the `Origin` header matches the request origin, and `boundedBody(request)` to reject oversized payloads.
- **SSRF Defense (`publicUrl`):** Only `http:`/`https:` on standard ports (`80`/`443`), without embedded credentials, non-IP hosts (`ipaddr.isValid`), non-local domains (`.localhost`, `.local`, `.internal`, `.test`, `.invalid`), and valid public domains (`tldts.getDomain`) are eligible for scraping.

---

## 9. Fault Tolerance, Heartbeats & Recovery

1. **Worker Heartbeats:** While alive, `worker/index.ts` writes `workers._id = workerId` every `10,000 ms` (and mirrors `heartbeatAt` onto the active `runs` document).
2. **Readiness Check (`GET /api/health`):** Returns `200` only when required env vars are configured, MongoDB responds, and at least one worker has a heartbeat within the last `30,000 ms`; otherwise returns `503` with boolean flags (`ready`, `configured`, `database`, `worker`).
3. **Abandonment Recovery (`recoverAbandonedRuns`):** Invoked before `createRun`, on `getRunView`, and on every worker poll iteration:
   - **Queued Timeout:** Queued runs older than `15` minutes (when a worker beat within `90s`) or `2` minutes (when no worker is active) transition to `failed`.
   - **Stale Running Recovery:** Running runs whose `heartbeatAt` is older than `90s` transition to `partial` if any `leads` exist for that run, or `failed` otherwise.
4. **Write Fencing (`researchStore`):** Every `setProgress`, `setStage`, `saveSource`, `saveLead`, and `finish` call verifies `{ _id: runId, workerId, status: "running" }` (via `assertOwned` or conditional filter). If recovery finalized a stalled run, late writes from the old worker fail with `RUN_INTERRUPTED` and cannot revive the terminal run.
5. **Non-Resumable Execution:** Recovered `partial` runs preserve all already-persisted leads and sources for inspection, but are not automatically re-queued or resumed from mid-pipeline.

---

## 10. Constraints & Explicit Non-Goals

- **Single Worker Scaling Ceiling:** Designed for a single worker process (`Instances: 1`) executing one run at a time, with up to `3` concurrent provider calls per run. Multi-worker distributed locking/lease renewal is intentionally out of scope for the MVP.
- **Context Window Truncation:** Sources stored up to `15,000` characters; Gemini prompts pass up to `9,000` characters per source (`6,500` head + `2,400` tail via `assessmentContent`) to preserve footer addresses while fitting bounded prompts. Excerpt validation still checks against the full saved `15,000`-character `source.content`.
- **Unimplemented Scope:** No multi-source claim verification engine, knowledge graph, email verification, password reset, CRM integration, billing, or automatic email/LinkedIn sending.
