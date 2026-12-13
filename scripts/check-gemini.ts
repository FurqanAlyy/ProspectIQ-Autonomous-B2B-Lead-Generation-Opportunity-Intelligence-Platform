import "./env";
import { z } from "zod";
import { collections } from "../lib/db/repository";
import { closeDatabase } from "../lib/db/mongodb";
import { AppError, safeError } from "../lib/config";
import { gemini } from "../lib/providers/gemini";
import { assessSavedSource } from "../lib/diagnostics/saved-assessment";
const id = process.argv[2];
if (!z.string().uuid().safeParse(id).success) {
  console.error("Usage: npm run check:gemini -- <saved-run-id>");
  process.exit(1);
}
try {
  const c = await collections();
  const run = await c.runs.findOne({ _id: id });
  if (!run)
    throw new AppError(
      "RUN_NOT_FOUND",
      "Run not found in the configured database.",
    );
  const [sources, operations] = await Promise.all([
    c.sources.find({ runId: id }).limit(2).toArray(),
    c.operations
      .find({ runId: id, provider: "olostep", status: "completed" })
      .toArray(),
  ]);
  if (
    sources.length !== 1 ||
    !["search", "scrape"].every((type) =>
      operations.some((op) => op.type === type),
    ) ||
    !operations.some(
      (op) =>
        op.type === "scrape" &&
        op.providerRequestId === sources[0].providerRequestId,
    )
  ) {
    throw new AppError(
      "SAVED_SOURCE_UNAVAILABLE",
      "This diagnostic requires one saved page with successful Olostep Search and matching Scrape provenance.",
    );
  }
  console.log(
    "Checking Gemini against the saved Olostep page (at most two attempts on HTTP 503, two-minute total budget). No new Olostep calls; the original run will remain unchanged.",
  );
  const result = await assessSavedSource(run, sources[0], gemini);
  console.log(JSON.stringify(result, null, 2));
  if (!result.evidence) process.exitCode = 1;
} catch (error) {
  console.error(JSON.stringify(safeError(error)));
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
