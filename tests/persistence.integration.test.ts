import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { randomUUID } from "node:crypto";
import {
  initializeDatabase,
  collections,
  createRun,
  claimRun,
  getRunView,
  recoverAbandonedRuns,
  researchStore,
} from "../lib/db/repository";
import { closeDatabase } from "../lib/db/mongodb";
import { executeResearch } from "../lib/pipeline/research";
import { POST } from "../app/api/runs/route";
import { authenticate, findSession, revokeSession } from "../lib/auth/service";
import { assertRunOwner } from "../lib/auth/server";
let authToken: string;
let userId: string;
const icp = {
  offering: "Accounting workflow software.",
  industry: "Accounting firms",
  geography: "UK",
  geographyMode: "serves" as const,
  service: "",
  serviceRequired: false,
};
let mongo: MongoMemoryReplSet;
beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({
    binary: { downloadDir: "/tmp/lead-finder-mongo-binaries" },
    replSet: { count: 1 },
  });
  vi.stubEnv("MONGODB_URI", mongo.getUri());
  vi.stubEnv("MONGODB_DB", "lead_finder_test");
  vi.stubEnv("OLOSTEP_API_KEY", "test-only-no-network");
  vi.stubEnv("GEMINI_API_KEY", "test-only-no-network");
  vi.stubEnv("GEMINI_MODEL", "test-only-no-network");
  await initializeDatabase();
  const auth = await authenticate("signup", {
    name: "Test User",
    email: "test@example.com",
    password: "test-password-123",
  });
  authToken = auth.token;
  userId = auth.user._id;
}, 120_000);
beforeEach(async () => {
  const c = await collections();
  await Promise.all(
    Object.values(c).map((collection) => collection.deleteMany({})),
  );
  await c.admission.insertOne({ _id: "global", revision: 0 });
});
afterAll(async () => {
  await closeDatabase();
  if (mongo) await mongo.stop();
  vi.unstubAllEnvs();
});

describe("MongoDB persistence and HTTP contract", () => {
  it("deduplicates concurrent requests with the same request key", async () => {
    const key = randomUUID();
    const results = await Promise.all([
      createRun(key, icp),
      createRun(key, icp),
    ]);
    expect(results[0].run._id).toBe(results[1].run._id);
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(await (await collections()).runs.countDocuments()).toBe(1);
    await expect(
      createRun(key, { ...icp, industry: "Agencies" }),
    ).rejects.toMatchObject({ code: "REQUEST_KEY_CONFLICT" });
  });
  it("allows only one atomic claim of the same queued run", async () => {
    const { run } = await createRun(randomUUID(), icp);
    const claims = await Promise.all([
      claimRun("worker-a", run._id),
      claimRun("worker-b", run._id),
    ]);
    expect(claims.filter(Boolean)).toHaveLength(1);
  });
  it("preserves results on reads and never exposes full scraped content", async () => {
    const { run } = await createRun(randomUUID(), icp);
    const claimed = await claimRun("test", run._id);
    const content =
      "Acme Accountants offers accounting services throughout the UK.";
    await executeResearch(claimed!, {
      store: researchStore("test"),
      web: {
        search: async () => ({
          id: "search-test",
          links: [{ url: "https://acme.co.uk", title: "Acme" }],
        }),
        scrape: async () => ({ id: "scrape-test", content, title: "Acme" }),
      },
      extract: async (_icp, criteria, source) => ({
        id: "gemini-test",
        extraction: {
          isCompanyWebsite: true,
          companyName: "Acme Accountants",
          companyNameExcerpt: content,
          assessments: criteria.map((c) => ({
            criterionId: c.id,
            status: "supported",
            explanation: "Explicitly stated.",
            quotes: [{ sourceId: source[0]._id, excerpt: content }],
          })),
        },
      }),
    });
    const first = await getRunView(run._id);
    const refreshed = await getRunView(run._id);
    expect(refreshed).toEqual(first);
    expect(first?.run.status).toBe("completed");
    expect(first?.leads).toHaveLength(1);
    expect(first?.sources[0]).not.toHaveProperty("content");
    expect(first?.run).not.toHaveProperty("payloadHash");
    expect(first?.operations).toHaveLength(5);
  });
  it("recovers interrupted work without allowing late worker updates to revive it", async () => {
    const { run } = await createRun(randomUUID(), icp);
    await claimRun("dead-worker", run._id);
    await (
      await collections()
    ).runs.updateOne(
      { _id: run._id },
      { $set: { heartbeatAt: new Date(Date.now() - 100_000).toISOString() } },
    );
    await recoverAbandonedRuns();
    expect((await getRunView(run._id))?.run.status).toBe("failed");
    await expect(
      researchStore("dead-worker").setStage(run._id, "qualifying"),
    ).rejects.toMatchObject({ code: "RUN_INTERRUPTED" });
    await researchStore("dead-worker").finish(run._id, "completed", []);
    expect((await getRunView(run._id))?.run.status).toBe("failed");
  });
  it("implements POST validation, idempotency, and payload conflict statuses", async () => {
    const requestKey = randomUUID();
    const request = (body: unknown) =>
      new Request("http://localhost/api/runs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: `lf_session=${authToken}`,
          Origin: "http://localhost",
        },
        body: JSON.stringify(body),
      });
    expect(
      (await POST(request({ requestKey, icp: { ...icp, industry: "" } })))
        .status,
    ).toBe(400);
    expect(await (await collections()).runs.countDocuments()).toBe(0);
    expect((await POST(request({ requestKey, icp }))).status).toBe(202);
    expect((await POST(request({ requestKey, icp }))).status).toBe(200);
    expect(
      (
        await POST(
          request({ requestKey, icp: { ...icp, industry: "Agencies" } }),
        )
      ).status,
    ).toBe(409);
  });
});

it("enforces admission limits during concurrent distinct submissions", async () => {
  const requests = await Promise.allSettled(
    Array.from({ length: 8 }, () => createRun(randomUUID(), icp)),
  );
  expect(requests.filter((r) => r.status === "fulfilled")).toHaveLength(3);
  expect(await (await collections()).runs.countDocuments()).toBe(3);
  for (const r of requests)
    if (r.status === "rejected")
      expect(r.reason).toMatchObject({ code: "QUEUE_FULL" });
});
it("enforces the daily limit even for completed runs and fails closed for invalid configuration", async () => {
  vi.stubEnv("MAX_RUNS_PER_DAY", "1");
  try {
    const { run } = await createRun(randomUUID(), icp);
    await (
      await collections()
    ).runs.updateOne({ _id: run._id }, { $set: { status: "completed" } });
    await expect(createRun(randomUUID(), icp)).rejects.toMatchObject({
      code: "DAILY_LIMIT",
    });
    vi.stubEnv("MAX_RUNS_PER_DAY", "invalid");
    await expect(createRun(randomUUID(), icp)).rejects.toMatchObject({
      code: "CONFIGURATION_INVALID",
    });
  } finally {
    vi.stubEnv("MAX_RUNS_PER_DAY", "20");
  }
});
it("retains queued runs while a healthy worker processes earlier work", async () => {
  const { run } = await createRun(randomUUID(), icp);
  const c = await collections();
  await c.runs.updateOne(
    { _id: run._id },
    { $set: { createdAt: new Date(Date.now() - 180_000).toISOString() } },
  );
  await c.workers.insertOne({
    _id: "alive",
    heartbeatAt: new Date().toISOString(),
  });
  await recoverAbandonedRuns();
  expect((await c.runs.findOne({ _id: run._id }))?.status).toBe("queued");
  await c.workers.deleteMany({});
  await recoverAbandonedRuns();
  expect((await c.runs.findOne({ _id: run._id }))?.status).toBe("failed");
});
it("keeps saved results partial after worker interruption", async () => {
  const { run } = await createRun(randomUUID(), icp);
  await claimRun("lost", run._id);
  const c = await collections();
  await c.leads.insertOne({
    _id: randomUUID(),
    runId: run._id,
    canonicalDomain: "acme.com",
    displayName: "Acme",
    website: "https://acme.com/",
    qualification: "needs_review",
    fitScore: 0,
    evidenceCoverage: 0,
    assessments: [],
    evidence: [],
    warnings: [],
  });
  await c.runs.updateOne(
    { _id: run._id },
    { $set: { heartbeatAt: new Date(Date.now() - 100_000).toISOString() } },
  );
  await recoverAbandonedRuns();
  expect((await getRunView(run._id))?.run.status).toBe("partial");
  expect((await getRunView(run._id))?.leads).toHaveLength(1);
});

it("saves grounded outreach once under concurrent requests and keeps evidence linked", async () => {
  const { generateOutreachDraft } = await import("../lib/db/repository");
  const { run } = await createRun(randomUUID(), icp);
  const claimed = await claimRun("outreach-test", run._id);
  await expect(generateOutreachDraft(run._id, "missing")).rejects.toMatchObject(
    { code: "LEAD_NOT_FOUND" },
  );
  const content =
    "Acme Accountants provides accounting services throughout the UK.";
  await executeResearch(claimed!, {
    store: researchStore("outreach-test"),
    web: {
      search: async () => ({
        id: "s",
        links: [{ url: "https://acme.co.uk/", title: "Acme" }],
      }),
      scrape: async () => ({ id: "p", title: "Acme", content }),
    },
    extract: async (_icp, criteria, pages) => ({
      id: "m",
      extraction: {
        isCompanyWebsite: true,
        companyName: "Acme Accountants",
        companyNameExcerpt: content,
        assessments: criteria.map((c) => ({
          criterionId: c.id,
          status: "supported",
          explanation: "As stated",
          quotes: [{ sourceId: pages[0]._id, excerpt: content }],
        })),
        outreach: [
          {
            sourceId: pages[0]._id,
            excerpt: content,
            subject: "your_services",
            invitation: "share_overview",
          },
        ],
      },
    }),
  });
  const before = await getRunView(run._id);
  const leadId = before!.leads[0]._id;
  const drafts = await Promise.all([
    generateOutreachDraft(run._id, leadId),
    generateOutreachDraft(run._id, leadId),
  ]);
  expect(drafts.filter((d) => d.created)).toHaveLength(1);
  expect(drafts[0].draft).toEqual(drafts[1].draft);
  expect(drafts[0].draft.status).toBe("ready");
  const after = await getRunView(run._id);
  expect(after!.operations).toEqual(before!.operations);
  expect(
    after!.leads[0].outreachDraft?.personalization?.references[0].sourceId,
  ).toBe(after!.sources[0]._id);
  await expect(
    generateOutreachDraft(randomUUID(), leadId),
  ).rejects.toMatchObject({ code: "LEAD_NOT_FOUND" });
});

it("isolates owned runs and revokes real sessions", async () => {
  const { run } = await createRun(randomUUID(), icp, userId);
  await expect(assertRunOwner(run._id, userId)).resolves.toBeUndefined();
  await expect(assertRunOwner(run._id, "another-user")).rejects.toMatchObject({
    code: "RUN_NOT_FOUND",
  });
  const auth = await authenticate("login", {
    email: "test@example.com",
    password: "test-password-123",
  });
  expect((await findSession(auth.token))?._id).toBe(userId);
  await revokeSession(auth.token);
  expect(await findSession(auth.token)).toBeNull();
  await expect(
    authenticate("login", { email: "test@example.com", password: "wrong" }),
  ).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
});
