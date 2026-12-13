import "./env";
import { missingConfiguration, safeError } from "../lib/config";
import { database, closeDatabase } from "../lib/db/mongodb";
const missing = missingConfiguration();
for (const key of [
  "OLOSTEP_API_KEY",
  "MONGODB_URI",
  "GEMINI_API_KEY",
  "GEMINI_MODEL",
])
  console.log(`${key}: ${missing.includes(key) ? "missing" : "configured"}`);
if (missing.length) process.exitCode = 1;
else {
  try {
    await (await database()).command({ ping: 1 });
    console.log(
      "MongoDB connection: ready. Provider credentials still require a live smoke test.",
    );
  } catch (error) {
    console.error(safeError(error).message);
    process.exitCode = 1;
  } finally {
    await closeDatabase();
  }
}
