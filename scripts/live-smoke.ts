import "./env";
import { randomUUID } from "node:crypto";
import { missingConfiguration, AppError } from "../lib/config";
import {
  createRun,
  claimRun,
  heartbeat,
  initializeDatabase,
  getRunView,
  researchStore,
} from "../lib/db/repository";
import { closeDatabase } from "../lib/db/mongodb";
import { olostep } from "../lib/providers/olostep";
import { gemini } from "../lib/providers/gemini";
import { executeResearch } from "../lib/pipeline/research";
import { summarizeRun } from "../lib/diagnostics/run-summary";
import { smokeError } from "../lib/diagnostics/smoke-error";
const preflight = process.argv.slice(2).includes("--preflight");
const args = process.argv.slice(2).filter((arg) => arg !== "--preflight");
const limit =
  args.length === 0
    ? 1
    : args.length === 2 && args[0] === "--limit"
      ? Number(args[1])
      : NaN;
if (!Number.isInteger(limit) || limit < 1 || limit > 5) {
  console.error("Usage: npm run smoke:live -- --limit 1..5 [--preflight]");
  process.exit(1);
}
console.log(
  preflight
    ? "Database preflight only: no run creation or provider calls."
    : `Live test: up to ${limit} companies; at most ${3 + limit} searches, ${3 * limit} scrapes, ${2 * limit} Gemini requests.`,
);
const missing = missingConfiguration();
if (missing.length) {
  console.error(
    `Missing settings: ${missing.join(", ")}. No provider calls made.`,
  );
  process.exit(1);
}
// Run with the normal worker stopped so this check owns the newly queued run.
let beat: NodeJS.Timeout | undefined;
let stage = "initialize_database";
let runId: string | undefined;
let researchStarted = false;
try {
  await initializeDatabase();
  console.log("Database collections and indexes: ready.");
  if (preflight) {
    console.log("Preflight passed. No run created and no provider calls made.");
  } else {
    stage = "create_run";
    const { run } = await createRun(randomUUID(), {
      offering: "Workflow automation software for accounting practices.",
      industry: "Accounting firms",
      geography: "United Kingdom",
      geographyMode: "serves",
      service: "Payroll services",
      serviceRequired: false,
      resultLimit: limit,
    });
    runId = run._id;
    console.log(`Created run: ${runId}`);
    stage = "claim_run";
    const workerId = `smoke-${randomUUID()}`;
    const claimed = await claimRun(workerId, run._id);
    if (!claimed || claimed._id !== run._id)
      throw new AppError(
        "SMOKE_CLAIM_FAILED",
        "Smoke run was not claimed. Stop other workers and finish queued runs before retrying.",
      );
    stage = "heartbeat";
    await heartbeat(workerId, run._id);
    beat = setInterval(() => {
      void heartbeat(workerId, run._id).catch(() => {});
    }, 10_000);
    stage = "research";
    researchStarted = true;
    console.log("Starting Olostep discovery and company research.");
    const baseStore = researchStore(workerId);
    const started = Date.now();
    let latestProgress = "Waiting for discovery";
    const ticker = setInterval(
      () =>
        console.log(
          `[${Math.round((Date.now() - started) / 1000)}s] ${latestProgress}`,
        ),
      10_000,
    );
    try {
      await executeResearch(claimed, {
        store: {
          ...baseStore,
          async setProgress(id, progress) {
            await baseStore.setProgress?.(id, progress);
            latestProgress = `${progress.processed}/${progress.selected} companies processed; ${progress.researched} saved; requests: ${progress.searchRequests} search, ${progress.scrapeRequests} scrape, ${progress.extractionRequests} Gemini`;
          },
          async saveOperation(op) {
            await baseStore.saveOperation(op);
            if (op.status !== "running")
              console.log(
                `${op.provider}:${op.type} ${op.status}${op.errorCode ? ` (${op.errorCode})` : ""}`,
              );
          },
        },
        web: olostep,
        extract: gemini,
      });
    } finally {
      clearInterval(ticker);
    }
    stage = "load_saved_result";
    const result = await getRunView(run._id);
    const liveOperations =
      result?.operations.filter((op) => op.status === "completed") || [];
    const evidence =
      result?.leads.reduce((count, lead) => count + lead.evidence.length, 0) ||
      0;
    if (result) console.log(JSON.stringify(summarizeRun(result), null, 2));
    else console.error("The saved smoke result could not be loaded.");
    if (
      result?.run.status !== "completed" ||
      !evidence ||
      !["search", "scrape", "extract"].every((type) =>
        liveOperations.some((op) => op.type === type),
      )
    )
      process.exitCode = 1;
  }
} catch (error) {
  console.error(
    JSON.stringify(
      {
        stage,
        ...(runId ? { runId } : {}),
        researchStarted,
        ...smokeError(error),
      },
      null,
      2,
    ),
  );
  process.exitCode = 1;
} finally {
  if (beat) clearInterval(beat);
  try {
    await closeDatabase();
  } catch (error) {
    console.error(
      JSON.stringify(
        { stage: "close_database", ...smokeError(error) },
        null,
        2,
      ),
    );
    process.exitCode = 1;
  }
}
