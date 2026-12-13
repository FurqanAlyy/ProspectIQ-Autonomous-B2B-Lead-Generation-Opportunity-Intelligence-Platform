import { missingConfiguration } from "@/lib/config";
import { collections } from "@/lib/db/repository";
import { json } from "@/lib/api";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  const configured = missingConfiguration().length === 0;
  let database = false;
  let worker = false;
  if (process.env.MONGODB_URI) {
    try {
      const c = await collections();
      await c.runs.findOne({}, { projection: { _id: 1 } });
      database = true;
      worker = !!(await c.workers.findOne({
        heartbeatAt: { $gte: new Date(Date.now() - 30_000).toISOString() },
      }));
    } catch {
      /* Only safe readiness flags are returned. */
    }
  }
  const ready = configured && database && worker;
  return json(
    {
      ready,
      configured,
      database,
      worker,
      scope: "up-to-five-companies",
      researchProvider: "olostep",
    },
    ready ? 200 : 503,
  );
}
