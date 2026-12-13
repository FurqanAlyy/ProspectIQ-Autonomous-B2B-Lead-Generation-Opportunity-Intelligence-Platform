# Deployment guide: Vercel and Render

Updated December 13, 2026. These are instructions for the current repository, not a record of a completed deployment. No hosting resources have been created by this documentation update.

## Choose a topology

| Option              | Web UI, auth and API    | Research execution                    | Data          |
| ------------------- | ----------------------- | ------------------------------------- | ------------- |
| A — Vercel + Render | Vercel Next.js project  | One Render Background Worker          | MongoDB Atlas |
| B — All Render      | Render Node Web Service | One separate Render Background Worker | MongoDB Atlas |

The current `worker/index.ts` is a persistent queue-polling process, not a Next.js route. Deploying only the web project does not run it. This guide uses Render for that process without adapting it to a platform-specific job system. Vercel's ordinary request-bound functions are not the execution model used for this worker. See [Vercel Functions](https://vercel.com/docs/functions) and [Render Background Workers](https://render.com/docs/background-workers).

Both components use the same repository revision and MongoDB database. They communicate through persisted runs, so no public worker URL, browser-to-worker CORS, Redis, or extra queue service is required. Keep one worker instance; multi-worker scheduling has not been accepted for this MVP.

```mermaid
flowchart LR
  Browser --> HTTPS[Vercel Next.js or Render Web Service]
  HTTPS <--> Atlas[(MongoDB Atlas)]
  RenderWorker[Render Background Worker] <--> Atlas
  RenderWorker --> Olostep[Olostep]
  RenderWorker --> Gemini[Gemini]
```

## 1. Prepare the release

1. Complete [tests.md](tests.md), including live and manual browser acceptance. Commit the application, lockfile and documentation; exclude `.env.local`, credentials and private data.
2. Select a supported Node 24 runtime for both services. The repository allows Node >=22, so explicitly selecting a major avoids unexpected upgrades. Render supports a `NODE_VERSION` service setting; see [Node version configuration](https://render.com/docs/node-version).
3. Create an Atlas database user with permissions to operate this app's collections/indexes. Atlas or another replica set is required for admission transactions.
4. Configure Atlas network access for both hosting environments and your authorized initialization machine. Account for actual outbound connectivity on your chosen plans; do not assume Vercel and Render share an IP. Keep permissions scoped to the application's database.
5. Choose separate database names/credentials for production versus preview/testing. Do not point untrusted preview builds at production data or paid research credentials.

Set these server-side environment variables on **both** web and worker:

| Variable           | Value                                        |
| ------------------ | -------------------------------------------- |
| `MONGODB_URI`      | Production Atlas/replica-set URI             |
| `MONGODB_DB`       | Same explicit database name on both services |
| `OLOSTEP_API_KEY`  | Regular Olostep API key                      |
| `GEMINI_API_KEY`   | Gemini API key                               |
| `GEMINI_MODEL`     | Accessible structured-output model name      |
| `MAX_RUNS_PER_DAY` | Deliberate global demo quota, e.g. `20`      |

Although provider calls run in the worker, current web readiness and submission configuration checks also require all four required settings. Never prefix keys with `NEXT_PUBLIC_`. No `NEXTAUTH_SECRET`, JWT secret or callback URL is required by the current custom opaque-session auth.

Initialize the intended database once from a trusted local terminal or service shell configured with those production variables:

```bash
npm ci
npm run check:config
npm run db:init
```

Verify the target database before running administrative commands. Initialization is additive/idempotent; do not run test cleanup scripts against production. Application/worker initialization also creates required indexes, but an explicit initialization check makes failures visible before launch.

## 2. Deploy the Render worker (both options)

Create **New → Background Worker**, connect the repository, and select the release branch/root directory.

| Setting       | Value                                         |
| ------------- | --------------------------------------------- |
| Runtime       | Node                                          |
| Node version  | Node 24, explicitly configured                |
| Build command | `npm ci --include=dev`                        |
| Start command | `npm run worker:start`                        |
| Instances     | 1                                             |
| Environment   | Shared variables above; `NODE_ENV=production` |

`tsx` is a runtime dependency; the worker executes TypeScript directly and does not require a Next.js build. Including development dependencies during installation also keeps the administrative tooling available. Use a background-worker instance suitable for continuous execution; confirm current availability and pricing in your account rather than assuming the web free tier includes a worker. See [Render worker documentation](https://render.com/docs/background-workers) and [pricing](https://render.com/pricing).

There is no listening port or HTTP health path for this process. Successful logs include `ProspectIQ worker ready...`. The worker writes a heartbeat every ten seconds. Review startup errors before opening research submissions.

## 3A. Deploy the web app on Vercel

1. Import the repository in Vercel and select the **Next.js** framework preset. Keep the repository root as the root directory.
2. Set install command `npm ci`, build command `npm run build`, and keep the framework's output-directory default. Do not select a static export or set a Render-style start command.
3. Select Node 24 in project settings if supported by the target environment; keep it consistent with the worker.
4. Add the shared environment variables to the **Production** environment. Configure previews separately, or omit production secrets there intentionally.
5. Deploy the release commit. The project uses server-side route handlers, MongoDB, and cookies; the normal Next.js integration is required. See [Next.js on Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs).
6. Open the deployed HTTPS URL and `/api/health`. With the Render worker connected to the same database, readiness should return 200 with all four flags true.

No `vercel.json`, queue adapter or daemon definition has been added. Do not move the research loop into a request handler or start a detached worker from an API response to make a web-only deployment appear functional.

## 3B. Deploy the web app on Render instead

Create **New → Web Service** from the same repository/revision. Use a Node web service, not a Static Site: this app needs server-side auth and APIs. [Render's Next.js guide](https://render.com/docs/deploy-nextjs-app) distinguishes those deployment modes.

| Setting                    | Value                                     |
| -------------------------- | ----------------------------------------- |
| Runtime                    | Node                                      |
| Node version               | Node 24                                   |
| Build command              | `npm ci --include=dev && npm run build`   |
| Start command              | `npm run start -- --port $PORT`           |
| Environment                | Shared variables; `NODE_ENV=production`   |
| Optional health-check path | `/api/health`, once the worker is running |

The existing start script binds `0.0.0.0`; passing Render's `$PORT` routes traffic correctly. See [Render port binding](https://render.com/docs/web-services). Keep the worker as a separate Background Worker, not a second process chained into the web start command.

`/api/health` checks downstream worker readiness as well as the web app. If used as a platform health check, an unavailable worker will make the web deployment unhealthy too. Deploy/verify the worker first and understand that dependency before enabling this check.

## 4. Hosted acceptance

Use the HTTPS public URL, since production session cookies are Secure.

- Register a new test account and confirm the dashboard redirect.
- Logout/login; confirm protected routes redirect when logged out.
- Confirm `/api/health` reports configuration, database and worker ready.
- Submit one small ICP from the dashboard. Check progress, saved evidence and the worker's run logs.
- Refresh the result and return to dashboard; verify the owned run appears.
- Request drafts for an eligible match and verify citations and cached repeat behavior. A limitation is correct if evidence is insufficient.
- Sign in as a second test account and verify the first account's research is inaccessible.
- Follow the responsive and evidence acceptance checklist in [tests.md](tests.md).

Use `npm run assign:run -- <run-id> <registered-email>` only from a trusted environment pointed at the correct database when assigning existing demo research. Historical records do not become public by deploying.

## 5. Operations and troubleshooting

| Failure                              | Check                                                                                            |
| ------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Build cannot find TypeScript/tooling | Install dev dependencies during build; use the lockfile and configured Node version.             |
| Port error on Render                 | Web service starts with `$PORT`; worker must be a Background Worker, not a Web Service.          |
| Health `database: false`             | Atlas access rules, URI, credentials and database connectivity from that service.                |
| Health `worker: false`               | Worker process running, same database, fresh heartbeat, provider configuration present.          |
| Login works locally but not hosted   | HTTPS, production cookie delivery, correct host, and server logs; do not disable Secure cookies. |
| Mutation returns 403                 | Browser origin must match request URL origin; inspect any custom proxy/host rewriting.           |
| Runs never leave queue               | Vercel/web deployment does not start the worker; inspect the separate worker.                    |
| Provider 503/timeout                 | Inspect saved operations; existing bounded retries apply. Do not raise caps as a deployment fix. |
| Old result is 404                    | Owner mismatch or unassigned historical run; use explicit assignment if authorized.              |

Deploy web and worker from compatible revisions. Prefer finishing active research before restarting the worker; interruption may preserve a partial result instead of resuming. Keep MongoDB data when rolling back code and verify optional-field compatibility. Monitor provider credits, global admission limits, worker heartbeats and failed operations.

Email verification, password recovery, and broader production operational hardening remain outside the current MVP. This guide does not certify a deployment or replace the final live acceptance checks.
