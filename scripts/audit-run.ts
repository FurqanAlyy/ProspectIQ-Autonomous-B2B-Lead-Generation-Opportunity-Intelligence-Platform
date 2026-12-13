import "./env";
import { z } from "zod";
import { collections } from "../lib/db/repository";
import { closeDatabase } from "../lib/db/mongodb";
import { smokeError } from "../lib/diagnostics/smoke-error";
import { auditRun } from "../lib/diagnostics/audit-run";
const id = process.argv[2];
if (!z.string().uuid().safeParse(id).success) {
  console.error("Usage: npm run audit:run -- <run-id>");
  process.exit(1);
}
try {
  const c = await collections();
  const run = await c.runs.findOne({ _id: id });
  if (!run) {
    console.error("Saved run not found.");
    process.exitCode = 1;
  } else {
    const [leads, sources] = await Promise.all([
      c.leads.find({ runId: id }).toArray(),
      c.sources.find({ runId: id }).toArray(),
    ]);
    const report = auditRun(run, leads, sources);
    console.log(JSON.stringify(report, null, 2));
    if (report.issues.length) process.exitCode = 1;
  }
} catch (error) {
  console.error(JSON.stringify(smokeError(error)));
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
