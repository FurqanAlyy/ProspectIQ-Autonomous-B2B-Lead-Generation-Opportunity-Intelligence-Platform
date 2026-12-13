<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Project context and handoff

Read [agent.md](Docs/agent.md) first for the current architecture, completed work, file map, invariants and verification status. Read only the task-relevant code after that; confirm current definitions before editing. The handoff is context, not a substitute for tests or applicable Next.js guidance above.

- Preserve Olostep as the mandatory live-data provider, deterministic scoring, exact evidence/provenance checks, request/deadline limits, atomic admission and recovery.
- Preserve real sessions and owner checks on research pages/APIs. Never expose historical unassigned runs automatically.
- Keep secrets server-side. Do not add automatic sending or pretend unsupported facts are verified.
- Use [commands.md](Docs/commands.md) and [tests.md](Docs/tests.md) for validation; report blocked checks honestly.
- Update the relevant documentation and `agent.md` after behavior changes. Deployment instructions are not permission to provision/publish services.
