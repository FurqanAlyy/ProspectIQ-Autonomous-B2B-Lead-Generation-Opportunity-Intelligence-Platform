import { createHash } from "node:crypto";
import { expect, it, vi } from "vitest";
import { assessSavedSource } from "../lib/diagnostics/saved-assessment";
import {
  normalizeCriteria,
  type RunRecord,
  type SourceRecord,
  type Extraction,
} from "../lib/contracts";
const icp = {
  offering: "Accounting workflow software",
  industry: "Accountants",
  geography: "UK",
  geographyMode: "serves" as const,
  service: "",
  serviceRequired: false,
};
const run: RunRecord = {
  _id: "run",
  requestKey: "key",
  payloadHash: "hash",
  icp,
  criteria: normalizeCriteria(icp),
  status: "partial",
  stage: "finalizing",
  createdAt: "2026-12-12T00:00:00Z",
  warnings: [],
};
const content =
  "Example Accountants provides accounting services to businesses in the UK.";
const source: SourceRecord = {
  _id: "source",
  runId: "run",
  leadId: "lead",
  provider: "olostep",
  requestedUrl: "https://example.com",
  title: "Example",
  content,
  contentHash: createHash("sha256").update(content).digest("hex"),
  retrievedAt: "2026-12-12T00:00:00Z",
  providerRequestId: "scrape_test",
  truncated: false,
};
const extraction: Extraction = {
  isCompanyWebsite: true,
  companyName: "Example Accountants",
  companyNameExcerpt: content,
  assessments: run.criteria.map((c) => ({
    criterionId: c.id,
    status: "supported",
    explanation: "Explicitly stated in the source.",
    quotes: [{ sourceId: "source", excerpt: content }],
  })),
};
it("reassesses the same evidence once without changing the original saved records", async () => {
  const before = JSON.stringify({ run, source });
  const extract = vi.fn(async () => ({ extraction }));
  const result = await assessSavedSource(run, source, extract);
  expect(extract).toHaveBeenCalledOnce();
  expect(extract.mock.calls[0]).toEqual([
    run.icp,
    run.criteria,
    [source],
    expect.any(AbortSignal),
  ]);
  expect(result).toMatchObject({
    savedRunUnchanged: true,
    reusedOlostepSource: true,
    evidence: 2,
    qualification: "match",
  });
  expect(JSON.stringify({ run, source })).toBe(before);
});
it.each([
  { ...source, runId: "other-run" },
  { ...source, content: "Altered content without updating its hash" },
])(
  "rejects invalid saved-source ownership or content before making a paid call",
  async (badSource) => {
    const extract = vi.fn();
    await expect(
      assessSavedSource(run, badSource, extract),
    ).rejects.toMatchObject({ code: "SAVED_SOURCE_INVALID" });
    expect(extract).not.toHaveBeenCalled();
  },
);
it("does not retry an active run", async () => {
  const extract = vi.fn();
  await expect(
    assessSavedSource({ ...run, status: "running" }, source, extract),
  ).rejects.toMatchObject({ code: "RUN_ACTIVE" });
  expect(extract).not.toHaveBeenCalled();
});
it("still downgrades fabricated quotes during diagnostic retries", async () => {
  const result = await assessSavedSource(run, source, async () => ({
    extraction: {
      ...extraction,
      assessments: extraction.assessments.map((a) => ({
        ...a,
        quotes: [
          {
            sourceId: "source",
            excerpt: "This excerpt does not exist in the stored page.",
          },
        ],
      })),
    },
  }));
  expect(result.evidence).toBe(0);
  expect(result.qualification).toBe("needs_review");
});

it("recovers from one HTTP 503 with a bounded retry and reports attempt count", async () => {
  const { AppError } = await import("../lib/config");
  const extract = vi
    .fn()
    .mockRejectedValueOnce(
      new AppError("PROVIDER_HTTP_503", "Unavailable", 503),
    )
    .mockResolvedValueOnce({ extraction });
  const result = await assessSavedSource(run, source, extract);
  expect(result.attempts).toBe(2);
  expect(result.evidence).toBe(2);
  expect(extract).toHaveBeenCalledTimes(2);
  expect(extract.mock.calls[0][3]).toBe(extract.mock.calls[1][3]);
});
it("stops after two unavailable responses rather than looping indefinitely", async () => {
  const { AppError } = await import("../lib/config");
  const extract = vi
    .fn()
    .mockRejectedValue(new AppError("PROVIDER_HTTP_503", "Unavailable", 503));
  await expect(assessSavedSource(run, source, extract)).rejects.toMatchObject({
    code: "PROVIDER_HTTP_503",
    message: expect.stringContaining("both attempts"),
  });
  expect(extract).toHaveBeenCalledTimes(2);
});
it.each([
  "PROVIDER_HTTP_403",
  "PROVIDER_HTTP_429",
  "PROVIDER_TIMEOUT",
  "GEMINI_SCHEMA",
])("does not automatically retry %s", async (code) => {
  const { AppError } = await import("../lib/config");
  const extract = vi.fn().mockRejectedValue(new AppError(code, "Failure"));
  await expect(assessSavedSource(run, source, extract)).rejects.toMatchObject({
    code,
  });
  expect(extract).toHaveBeenCalledOnce();
});
