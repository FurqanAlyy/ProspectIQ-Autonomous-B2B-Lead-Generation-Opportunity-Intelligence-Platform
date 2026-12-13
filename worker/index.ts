import "../scripts/env";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { missingConfiguration, safeError } from "../lib/config";
import { closeDatabase } from "../lib/db/mongodb";
import {
  initializeDatabase,
  claimRun,
  heartbeat,
  recoverAbandonedRuns,
  researchStore,
} from "../lib/db/repository";
import { olostep } from "../lib/providers/olostep";
import { gemini } from "../lib/providers/gemini";
import { executeResearch } from "../lib/pipeline/research";

const missing = missingConfiguration();
if (missing.length) {
  console.error(`Worker cannot start. Missing settings: ${missing.join(", ")}`);
  process.exit(1);
}
const workerId = randomUUID();
const shutdown = new AbortController();
process.on("SIGINT", () => shutdown.abort());
process.on("SIGTERM", () => shutdown.abort());
let activeRun: string | undefined;
let beat: NodeJS.Timeout | undefined;
try {
  await initializeDatabase();
  await heartbeat(workerId);
  beat = setInterval(() => {
    void heartbeat(workerId, activeRun).catch(() =>
      console.error("Worker heartbeat could not be saved."),
    );
  }, 10_000);
  console.log(
    "ProspectIQ worker ready. Olostep research enabled; processing one run at a time.",
  );
  while (!shutdown.signal.aborted) {
    try {
      await recoverAbandonedRuns();
      const run = await claimRun(workerId);
      if (run) {
        activeRun = run._id;
        console.log(`Research started: ${run._id}`);
        await executeResearch(run, {
          store: researchStore(workerId),
          web: olostep,
          extract: gemini,
          signal: shutdown.signal,
        });
        console.log(`Research finished: ${run._id}`);
        activeRun = undefined;
      } else await sleep(1500, undefined, { signal: shutdown.signal });
    } catch (error) {
      if (shutdown.signal.aborted) break;
      console.error(safeError(error).code);
      await sleep(3000, undefined, { signal: shutdown.signal }).catch(() => {});
    }
  }
} catch (error) {
  console.error(`Worker startup failed: ${safeError(error).message}`);
  process.exitCode = 1;
} finally {
  if (beat) clearInterval(beat);
  await closeDatabase();
}
