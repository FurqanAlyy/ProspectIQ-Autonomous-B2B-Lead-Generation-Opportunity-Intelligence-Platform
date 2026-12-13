import "./env";
import { initializeAuth } from "../lib/auth/service";
import { initializeDatabase } from "../lib/db/repository";
import { closeDatabase } from "../lib/db/mongodb";
import { safeError } from "../lib/config";
try {
  await initializeDatabase();
  await initializeAuth();
  console.log("MongoDB collections and indexes are ready.");
} catch (error) {
  console.error(safeError(error).message);
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
