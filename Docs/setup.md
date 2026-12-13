# Local setup

Run commands from the repository root. See [commands.md](commands.md) for the full command reference and [tests.md](tests.md) for acceptance testing.

## Prerequisites

- Node.js 22 or later; use Node 24 consistently across local and hosted environments. The package currently allows `>=22.0.0`.
- npm and the committed package lock.
- MongoDB Atlas or a MongoDB replica set. A standalone MongoDB server is insufficient because admission uses transactions.
- An Olostep API key (the dashboard's regular **Default** API key, not an MCP OAuth credential), available credits, and a Gemini API key with access to a structured-output-capable model.
- Two terminals for the web app and research worker.

## Install and configure

```bash
npm ci
cp .env.example .env.local
```

Only copy the example if `.env.local` does not already exist. Fill the file locally; never commit or paste secrets.

| Variable           | Required | Purpose                                                            |
| ------------------ | -------- | ------------------------------------------------------------------ |
| `MONGODB_URI`      | Yes      | Atlas/replica-set connection string                                |
| `MONGODB_DB`       | No       | Database name, defaults to `lead_finder`                           |
| `OLOSTEP_API_KEY`  | Yes      | Olostep Search and Scrape                                          |
| `GEMINI_API_KEY`   | Yes      | Structured extraction                                              |
| `GEMINI_MODEL`     | Yes      | Accessible model name, without `models/` or an endpoint URL        |
| `MAX_RUNS_PER_DAY` | No       | Global rolling-day run limit; defaults to 20, valid integer 1–1000 |

Keep all values server-side; do not add `NEXT_PUBLIC_` prefixes. No auth secret is needed by the current opaque-session implementation. Scripts and the worker load `.env.local`, then `.env`, without overriding existing process environment values. Next.js loads its environment normally. Restart both processes after configuration changes.

```bash
npm run check:config
npm run db:init
```

The first command checks configuration presence and MongoDB connectivity, not live provider credentials. The second creates research/authentication indexes and the admission guard without deleting research.

## Run the app

Terminal one:

```bash
npm run dev
```

Terminal two:

```bash
npm run worker:dev
```

Open `http://localhost:3000`. Register at `/signup` using a name, email, and password of at least 12 characters. Successful signup creates a session and redirects to `/dashboard`. Use the existing **Use example** ICP preset, review it, and submit. This spends provider credits. Research is saved before execution and remains accessible after refresh.

`/api/health` returns 200 only when configuration, MongoDB, and a recent worker heartbeat are available. A 503 includes safe flags identifying the missing dependency. The web server alone cannot process queued research.

## Accounts and existing research

New browser-created runs belong to the signed-in user. Research pages, result APIs and outreach generation require that owner. Logging out revokes the session; expired sessions require login again. Passwords use salted scrypt and sessions store token hashes, with seven-day expiry. Login/signup attempts are throttled in MongoDB.

Historical and CLI-created runs have no owner by default. After registering, assign a run explicitly:

```bash
npm run assign:run -- <run-id> <registered-email>
```

Use real values without angle brackets. This local administrator command updates ownership only if the run is unassigned or already belongs to the same account. It refuses to transfer another user's run. Do not automatically claim every historical record for the first registrant.

## Research and drafts

Results include qualification, criterion-level evidence and gaps, sources, provider errors, and available intelligence fields. Only confirmed matches with a valid personalization plan can produce grounded drafts. Select **Generate outreach drafts** on a match card. Repeating it returns the saved draft; it does not spend extra provider requests. Missing evidence or older runs without a plan produce a limitation. A new research run is required to collect a new plan.

## Production mode locally

```bash
npm run build
npm run start
```

Run `npm run worker:start` separately. Production cookies are Secure: test authenticated production behavior behind HTTPS. Plain HTTP local production testing can differ across browsers; use development mode for normal local account testing. Hosted instructions are in [deployment.md](deployment.md).

## Troubleshooting

| Symptom                                                               | Action                                                                                                                                                               |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MongoDB connection fails                                              | Check URI, credentials, database/network access and TLS; transactions require a replica set.                                                                         |
| Worker is not ready                                                   | Start the separate worker, check its startup log, and confirm both processes use the same database.                                                                  |
| Run stays queued                                                      | Inspect worker readiness. Queued runs expire after 2 minutes without a healthy worker, or 15 minutes with a healthy worker. Submit a new run after fixing the issue. |
| Running work is interrupted                                           | Saved results become partial, or failed if none were saved, after stale-heartbeat recovery. There is no automatic resume of the old run.                             |
| Gemini 503/timeout                                                    | Inspect saved operations. Bounded retries share the run budget; do not simply raise limits.                                                                          |
| Unknown criteria/no signals                                           | Inspect actual excerpts. Missing public evidence is a legitimate outcome.                                                                                            |
| 401/redirect to login                                                 | Session missing, expired, or revoked; log in.                                                                                                                        |
| Research returns 404                                                  | Wrong owner, missing run, or unassigned historical run. Use the explicit assignment command where appropriate.                                                       |
| Signup/login returns 429                                              | Wait for the configured throttle window; do not bypass admission/auth protections.                                                                                   |
| Smoke test cannot claim run                                           | Stop the ordinary worker before the standalone smoke script. Restart it afterward.                                                                                   |
| Tests/server fail with `EPERM`                                        | Local socket binding or Mongo binary execution is restricted; rerun in an unrestricted development environment.                                                      |
| Hydration warnings mention `bis_skin_checked` or extension attributes | Retry with extensions disabled/private browsing before changing rendering logic.                                                                                     |

Email verification, password recovery, automatic outreach sending and CRM integrations are not implemented.
