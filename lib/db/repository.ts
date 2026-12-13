import { composeOutreach, outreachDraftSchema } from "../intelligence/outreach";
import { compareLeads } from "../qualification";
import { createHash, randomUUID } from "node:crypto";
import { MongoServerError, type ClientSession } from "mongodb";
import { database, client } from "./mongodb";
import { AppError } from "../config";
import {
  normalizeCriteria,
  type IcpInput,
  type RunRecord,
  type LeadResult,
  type SourceRecord,
  type Operation,
  type RunView,
  type Stage,
  type RunStatus,
  type RunProgress,
} from "../contracts";

export async function collections() {
  const db = await database();
  return {
    runs: db.collection<RunRecord>("runs"),
    leads: db.collection<LeadResult>("leads"),
    sources: db.collection<SourceRecord>("sources"),
    operations: db.collection<Operation>("operations"),
    admission: db.collection<{ _id: string; revision: number }>("admission"),
    workers: db.collection<{ _id: string; heartbeatAt: string }>("workers"),
  };
}
let indexes: Promise<void> | undefined;
export function initializeDatabase() {
  indexes ??= (async () => {
    const c = await collections();
    await c.admission.updateOne(
      { _id: "global" },
      { $setOnInsert: { revision: 0 } },
      { upsert: true },
    );
    await Promise.all([
      c.runs.createIndex({ requestKey: 1 }, { unique: true }),
      c.runs.createIndex({ status: 1, createdAt: 1 }),
      c.runs.createIndex({ ownerId: 1, createdAt: -1 }),
      c.leads.createIndex({ runId: 1, canonicalDomain: 1 }, { unique: true }),
      c.sources.createIndex({ leadId: 1, requestedUrl: 1 }, { unique: true }),
      c.sources.createIndex({ runId: 1 }),
      c.operations.createIndex({ runId: 1, startedAt: 1 }),
    ]);
  })().catch((error) => {
    indexes = undefined;
    throw error;
  });
  return indexes;
}
export async function createRun(
  requestKey: string,
  icp: IcpInput,
  ownerId?: string,
) {
  await initializeDatabase();
  await recoverAbandonedRuns();
  const session = (await client()).startSession();
  try {
    return await session.withTransaction(
      async () => {
        const { admission } = await collections();
        // All admission transactions write one document, preventing count/insert races.
        const guard = await admission.updateOne(
          { _id: "global" },
          { $inc: { revision: 1 } },
          { session },
        );
        if (guard.matchedCount !== 1)
          throw new AppError(
            "ADMISSION_UNAVAILABLE",
            "Admission control needs database initialization. Run db:init before submitting research.",
            503,
          );
        return createRunInTransaction(requestKey, icp, session, ownerId);
      },
      {
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" },
        maxCommitTimeMS: 10000,
      },
    );
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 20)
      throw new AppError(
        "MONGODB_TRANSACTIONS_REQUIRED",
        "Research admission requires MongoDB Atlas or a replica set, not a standalone MongoDB server.",
        503,
      );
    throw error;
  } finally {
    await session.endSession();
  }
}
async function createRunInTransaction(
  requestKey: string,
  icp: IcpInput,
  session: ClientSession,
  ownerId?: string,
) {
  const { runs } = await collections();
  const payloadHash = createHash("sha256")
    .update(JSON.stringify(icp))
    .digest("hex");
  const existing = await runs.findOne({ requestKey }, { session });
  if (existing) {
    if (existing.payloadHash !== payloadHash || existing.ownerId !== ownerId)
      throw new AppError(
        "REQUEST_KEY_CONFLICT",
        "This request key was already used for a different profile.",
        409,
      );
    return { run: existing, created: false };
  }
  // Count and insertion are serialized by the transaction admission document.
  if (
    (await runs.countDocuments(
      { status: { $in: ["queued", "running"] } },
      { session },
    )) >= 3
  )
    throw new AppError(
      "QUEUE_FULL",
      "Research is busy. Please try again after the current runs finish.",
      429,
    );
  const dailyLimit = Number(process.env.MAX_RUNS_PER_DAY || 20);
  if (!Number.isInteger(dailyLimit) || dailyLimit < 1 || dailyLimit > 1000)
    throw new AppError(
      "CONFIGURATION_INVALID",
      "MAX_RUNS_PER_DAY must be an integer between 1 and 1000.",
      503,
    );
  const since = new Date(Date.now() - 86_400_000).toISOString();
  if (
    (await runs.countDocuments({ createdAt: { $gte: since } }, { session })) >=
    dailyLimit
  )
    throw new AppError(
      "DAILY_LIMIT",
      "The demo research limit has been reached. Existing results are still available.",
      429,
    );
  const run: RunRecord = {
    _id: randomUUID(),
    requestKey,
    payloadHash,
    icp,
    criteria: normalizeCriteria(icp),
    pipelineVersion: 2,
    ...(ownerId ? { ownerId } : {}),
    status: "queued",
    stage: "queued",
    createdAt: new Date().toISOString(),
    warnings: [],
  };
  try {
    await runs.insertOne(run, { session });
    return { run, created: true };
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) {
      const winner = await runs.findOne({ requestKey }, { session });
      if (winner?.payloadHash === payloadHash && winner.ownerId === ownerId)
        return { run: winner, created: false };
      throw new AppError(
        "REQUEST_KEY_CONFLICT",
        "This request key was already used for a different profile.",
        409,
      );
    }
    throw error;
  }
}
export async function claimRun(workerId: string, runId?: string) {
  const { runs } = await collections();
  const now = new Date().toISOString();
  return runs.findOneAndUpdate(
    { status: "queued", ...(runId ? { _id: runId } : {}) },
    {
      $set: {
        status: "running",
        stage: "discovering",
        startedAt: now,
        heartbeatAt: now,
        workerId,
      },
    },
    { sort: { createdAt: 1 }, returnDocument: "after" },
  );
}
export async function heartbeat(workerId: string, runId?: string) {
  const c = await collections();
  const heartbeatAt = new Date().toISOString();
  await c.workers.updateOne(
    { _id: workerId },
    { $set: { heartbeatAt } },
    { upsert: true },
  );
  if (runId)
    await c.runs.updateOne(
      { _id: runId, workerId, status: "running" },
      { $set: { heartbeatAt } },
    );
}
export async function recoverAbandonedRuns() {
  const c = await collections();
  const now = new Date().toISOString();
  const healthyWorker = await c.workers.findOne({
    heartbeatAt: { $gte: new Date(Date.now() - 90_000).toISOString() },
  });
  await c.runs.updateMany(
    {
      status: "queued",
      createdAt: {
        $lt: new Date(
          Date.now() - (healthyWorker ? 900_000 : 120_000),
        ).toISOString(),
      },
    },
    {
      $set: {
        status: "failed",
        finishedAt: now,
        error:
          "The queue wait limit was reached. Check worker health and submit a new run.",
      },
    },
  );
  const abandoned = await c.runs
    .find({
      status: "running",
      heartbeatAt: { $lt: new Date(Date.now() - 90_000).toISOString() },
    })
    .toArray();
  for (const run of abandoned) {
    const hasResult = await c.leads.countDocuments({ runId: run._id });
    await c.runs.updateOne(
      { _id: run._id, status: "running", heartbeatAt: run.heartbeatAt },
      {
        $set: {
          status: hasResult ? "partial" : "failed",
          finishedAt: now,
          error:
            "The research worker was interrupted. Saved results have been retained.",
        },
      },
    );
  }
}
export async function getRunView(id: string): Promise<RunView | null> {
  await recoverAbandonedRuns();
  const c = await collections();
  const run = await c.runs.findOne({ _id: id });
  if (!run) return null;
  const [leads, sources, operations] = await Promise.all([
    c.leads.find({ runId: id }).toArray(),
    c.sources
      .find({ runId: id }, { projection: { content: 0, contentHash: 0 } })
      .toArray(),
    c.operations.find({ runId: id }).sort({ startedAt: 1 }).toArray(),
  ]);
  const {
    requestKey: _key,
    payloadHash: _hash,
    workerId: _worker,
    ...publicRun
  } = run;
  return {
    run: publicRun,
    leads: leads.sort(compareLeads),
    sources,
    operations,
  };
}
export interface ResearchStore {
  setProgress?(runId: string, progress: RunProgress): Promise<void>;
  setStage(runId: string, stage: Stage): Promise<void>;
  saveSource(source: SourceRecord): Promise<void>;
  saveLead(lead: LeadResult): Promise<void>;
  saveOperation(operation: Operation): Promise<void>;
  finish(
    runId: string,
    status: RunStatus,
    warnings: string[],
    error?: string,
  ): Promise<void>;
}
export function researchStore(workerId: string): ResearchStore {
  const assertOwned = async (runId: string) => {
    const { runs } = await collections();
    if (!(await runs.findOne({ _id: runId, workerId, status: "running" })))
      throw new AppError(
        "RUN_INTERRUPTED",
        "This research run is no longer active.",
      );
  };
  return {
    async setProgress(runId, progress) {
      await assertOwned(runId);
      const c = await collections();
      const fields = Object.fromEntries(
        Object.entries(progress).map(([key, value]) => [
          `progress.${key}`,
          value,
        ]),
      );
      await c.runs.updateOne(
        { _id: runId, workerId, status: "running" },
        { $max: fields },
      );
    },
    async setStage(runId, stage) {
      await assertOwned(runId);
      const c = await collections();
      await c.runs.updateOne(
        { _id: runId, workerId, status: "running" },
        { $set: { stage } },
      );
    },
    async saveSource(source) {
      await assertOwned(source.runId);
      const c = await collections();
      await c.sources.insertOne(source);
    },
    async saveLead(lead) {
      await assertOwned(lead.runId);
      const c = await collections();
      await c.leads.replaceOne({ _id: lead._id, runId: lead.runId }, lead, {
        upsert: true,
      });
    },
    async saveOperation(operation) {
      const c = await collections();
      await c.operations.replaceOne({ _id: operation._id }, operation, {
        upsert: true,
      });
    },
    async finish(runId, status, warnings, error) {
      const c = await collections();
      await c.runs.updateOne(
        { _id: runId, workerId, status: "running" },
        {
          $set: {
            status,
            stage: "finalizing",
            warnings,
            finishedAt: new Date().toISOString(),
            ...(error ? { error } : {}),
          },
        },
      );
    },
  };
}

export async function generateOutreachDraft(runId: string, leadId: string) {
  const c = await collections();
  const run = await c.runs.findOne({ _id: runId });
  const lead = await c.leads.findOne({ _id: leadId, runId });
  if (!run || !lead)
    throw new AppError("LEAD_NOT_FOUND", "Lead not found.", 404);
  if (!["completed", "partial", "failed"].includes(run.status))
    throw new AppError(
      "RESEARCH_ACTIVE",
      "Wait for research to finish before generating outreach.",
      409,
    );
  if (lead.outreachDraft)
    return {
      draft: outreachDraftSchema.parse(lead.outreachDraft),
      created: false,
    };
  const sources = await c.sources.find({ runId, leadId }).toArray();
  const draft = outreachDraftSchema.parse(composeOutreach(run, lead, sources));
  const result = await c.leads.updateOne(
    { _id: leadId, runId, outreachDraft: { $exists: false } },
    { $set: { outreachDraft: draft } },
  );
  if (result.modifiedCount) return { draft, created: true };
  const saved = await c.leads.findOne({ _id: leadId, runId });
  if (!saved?.outreachDraft)
    throw new AppError(
      "OUTREACH_SAVE_FAILED",
      "Could not save the outreach draft. Please try again.",
      503,
    );
  return {
    draft: outreachDraftSchema.parse(saved.outreachDraft),
    created: false,
  };
}
