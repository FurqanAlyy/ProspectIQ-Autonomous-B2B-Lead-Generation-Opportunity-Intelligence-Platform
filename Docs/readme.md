# ProspectIQ

An Olostep-powered B2B research application that finds companies matching an Ideal Customer Profile (ICP), explains the fit with source evidence, detects potential opportunities, and prepares personalized outreach drafts.

Built for the Agents at Work (Olostep) hackathon, December 12–13, 2026. Selected challenge: **find potential B2B customers matching an ideal profile and explain why each fits**.

## What is implemented

- Public landing page, real signup/login, and an authenticated dashboard with recent research.
- ICP offering, industry, geography interpretation, services, must-haves, preferences, exclusions, and up to five results.
- Olostep Search and Scrape for discovery and company research; no alternative web provider or fabricated live results.
- Adaptive follow-up research prioritizing missing required criteria, avoiding repeated URLs, and recording decisions and stop reasons.
- Gemini structured assessment, deterministic qualification, validated source excerpts, and ranked results.
- Evidence-backed hiring, expansion, product/service, technology, partnership, and announcement observations, separated from hypothetical opportunities.
- On-demand email and LinkedIn drafts using a validated Gemini-selected personalization plan. Nothing is sent automatically.
- MongoDB persistence, a separate background worker, bounded retries, transactional admission limits, and recovery that preserves saved results.
- Salted scrypt passwords, hashed expiring sessions, HttpOnly cookies, and owner-only access to research pages and APIs.

## Architecture

```mermaid
flowchart LR
  User --> Web[Next.js UI and API]
  Web --> DB[(MongoDB)]
  Worker[Node TypeScript worker] <--> DB
  Worker --> Olostep[Olostep Search and Scrape]
  Worker --> Gemini[Gemini structured assessment]
  Worker --> Evidence[Evidence validation and deterministic scoring]
  Evidence --> DB
  Web --> Drafts[Validated outreach draft assembly]
```

Stack: Next.js 16.5.1 App Router, React 19, TypeScript, CSS/Tailwind tooling, MongoDB official driver, Olostep REST, Gemini, and a Node.js worker. No FastAPI, Redis, graph database, or separate authentication service is required.

## Start locally

Follow [setup.md](setup.md) to install dependencies, configure `.env.local`, initialize MongoDB, and run **both** the web app and worker. Register at `/signup`, then start research from `/dashboard`.

## Limits and evidence policy

A five-company run permits at most **8 searches, 15 scrapes, 10 Gemini attempts, 3 concurrent provider calls, and 240 seconds**. Smaller requested result counts reduce request budgets. Retries consume the same budgets. The worker processes one run at a time; run one worker instance for this MVP.

A score measures supported ICP fit, not buying intent. Exact excerpts and provenance are validated, but this is not independent semantic verification or multi-source corroboration. Opportunity interpretations remain conditional. No evidence means unknown or a stated limitation, not an invented fact. Historical runs are not retroactively reprocessed.

## Validation status — December 13, 2026

- Latest implementation checks: **120 unit/provider/API tests**, **11 MongoDB integration tests**, TypeScript, and production build passed.
- Earlier live run `51a26991-9e70-4154-b4c9-f14ce6a0862b`: five leads, sixteen evidence excerpts, completed despite a recovered Gemini 503.
- That historical run does **not** validate the later planner, signal, outreach, authentication, and frontend changes end to end. A fresh live run and browser acceptance remain release gates.
- Latest visual review was unavailable: no browser was connected; a local production server attempt was blocked by `EPERM`.
- Deployment has not been performed. Knowledge graph and a standalone multi-source claim verification engine are not implemented. Email verification and password recovery are not included.

## Documentation

| File                                       | Purpose                                                  |
| ------------------------------------------ | -------------------------------------------------------- |
| [setup.md](setup.md)                       | Local configuration, accounts, worker, troubleshooting   |
| [documentation.md](documentation.md)       | Current PRD, workflow, ERD, API and reliability design   |
| [systemDesign.md](systemDesign.md)         | System architecture, admission, planner, recovery & data |
| [phasePlan.md](phasePlan.md)               | Completed phases and remaining acceptance gates          |
| [intelligencePlan.md](intelligencePlan.md) | Actual intelligence scope and limitations                |
| [deployment.md](deployment.md)             | Vercel + Render and all-Render deployment instructions   |
| [tests.md](tests.md)                       | Automated tests and complete manual acceptance procedure |
| [commands.md](commands.md)                 | Every npm script, arguments, side effects and costs      |
| [agent.md](agent.md)                       | Focused context and file map for future coding agents    |

## Submission checklist

- [ ] Public repository with no credentials or private data committed.
- [ ] Fresh end-to-end research and account-isolation acceptance completed.
- [ ] Web application and worker deployed and monitored.
- [ ] Demo video recorded and posted on X and LinkedIn.
- [ ] Repository, app, video, and social links verified.

[Olostep documentation](https://docs.olostep.com/get-started/welcome) is the reference for the mandatory live-data integration.
