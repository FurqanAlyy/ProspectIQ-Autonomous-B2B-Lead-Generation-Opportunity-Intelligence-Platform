import "./env";
import { z } from "zod";
import { collections } from "../lib/db/repository";
import { closeDatabase } from "../lib/db/mongodb";
import { safeError } from "../lib/config";
import { summarizeRun } from "../lib/diagnostics/run-summary";

const id = process.argv[2];
if (!z.string().uuid().safeParse(id).success) {
  console.error("Usage: npm run inspect:run -- <run-id>");
  process.exit(1);
}
try {
  // Read only: no worker claims, stale-run updates, or paid API requests.
  const c = await collections();
  const run = await c.runs.findOne({ _id: id });
  if (!run) {
    console.error("Run not found in the configured database.");
    process.exitCode = 1;
  } else {
    const [leads, operations] = await Promise.all([
      c.leads.find({ runId: id }).toArray(),
      c.operations.find({ runId: id }).sort({ startedAt: 1 }).toArray(),
    ]);
    console.log(
      JSON.stringify(
        summarizeRun({ run, leads, operations, sources: [] }),
        null,
        2,
      ),
    );
  }
} catch (error) {
  console.error(safeError(error).message);
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
