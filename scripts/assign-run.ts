import "./env";
import { z } from "zod";
import { authCollections } from "../lib/auth/service";
import { emailSchema } from "../lib/auth/contracts";
import { collections } from "../lib/db/repository";
import { closeDatabase } from "../lib/db/mongodb";
try {
  const id = z.uuid().parse(process.argv[2]);
  const email = emailSchema.parse(process.argv[3]);
  const user = await (await authCollections()).users.findOne({ email });
  if (!user) throw new Error("Register the account before assigning research.");
  const c = await collections();
  const result = await c.runs.updateOne(
    { _id: id, $or: [{ ownerId: { $exists: false } }, { ownerId: user._id }] },
    { $set: { ownerId: user._id } },
  );
  if (!result.matchedCount)
    throw new Error("Run missing or already assigned to a different account.");
  console.log("Research is now available in the account dashboard.");
} catch (error) {
  console.error(error instanceof Error ? error.message : "Assignment failed.");
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
