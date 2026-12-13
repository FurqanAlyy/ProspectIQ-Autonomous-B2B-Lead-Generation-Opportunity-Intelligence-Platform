import { expect, it } from "vitest";
import { createHash } from "node:crypto";
import { auditRun } from "../lib/diagnostics/audit-run";
import {
  normalizeCriteria,
  type RunRecord,
  type SourceRecord,
  type LeadResult,
} from "../lib/contracts";
const icp = {
  offering: "Accounting automation software",
  industry: "Accounting",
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
  status: "completed",
  stage: "finalizing",
  createdAt: "now",
  warnings: [],
};
const content = "We provide accounting services throughout the UK.";
const source: SourceRecord = {
  _id: "source",
  runId: "run",
  leadId: "lead",
  provider: "olostep",
  providerRequestId: "scrape",
  requestedUrl: "https://acme.com/",
  title: "Acme",
  content,
  contentHash: createHash("sha256").update(content).digest("hex"),
  retrievedAt: "2026-12-12T00:00:00Z",
  truncated: false,
};
const lead: LeadResult = {
  _id: "lead",
  runId: "run",
  canonicalDomain: "acme.com",
  displayName: "Acme",
  website: "https://acme.com/",
  qualification: "match",
  fitScore: 100,
  evidenceCoverage: 100,
  assessments: run.criteria.map((c) => ({
    criterionId: c.id,
    status: "supported",
    explanation: "As stated",
    evidenceIds: ["e"],
  })),
  evidence: [
    {
      id: "e",
      sourceId: "source",
      excerpt: content,
      verificationStatus: "verified",
    },
  ],
  warnings: [],
};
it("audits saved evidence without declaring semantic correctness", () => {
  const report = auditRun(run, [lead], [source]);
  expect(report.structuralCheck).toBe("passed");
  expect(report.semanticReview).toContain("Required");
  expect(report.leads[0].criteria[0].evidence[0].url).toBe(source.requestedUrl);
  expect(JSON.stringify(report)).not.toContain("contentHash");
});
it.each([
  { ...source, leadId: "other" },
  { ...source, contentHash: "tampered" },
  { ...source, requestedUrl: "https://other.com/" },
  { ...source, providerRequestId: "" },
])(
  "rejects wrong ownership, changed sources, domains and missing provenance",
  (s) => {
    expect(auditRun(run, [lead], [s]).structuralCheck).toBe("failed");
  },
);
it("rejects duplicate domains, dangling citations and incorrect scores", () => {
  const report = auditRun(
    run,
    [
      {
        ...lead,
        fitScore: 0,
        assessments: [{ ...lead.assessments[0], evidenceIds: ["invented"] }],
      },
      lead,
    ],
    [source],
  );
  expect(report.issues.some((i) => i.includes("duplicate domain"))).toBe(true);
  expect(
    report.issues.some((i) => i.includes("missing evidence reference")),
  ).toBe(true);
  expect(report.issues.some((i) => i.includes("stored score"))).toBe(true);
});
