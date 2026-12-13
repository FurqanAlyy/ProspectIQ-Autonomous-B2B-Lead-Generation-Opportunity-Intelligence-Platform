import { expect, it } from "vitest";
import { groupCandidates, pageUrls } from "../lib/pipeline/discovery";
import {
  compareLeads,
  mergeValidated,
  score,
  validateEvidence,
} from "../lib/qualification";
import type { Criterion, SourceRecord, Extraction } from "../lib/contracts";
it("groups www variants and rejects cross-domain and nonresearch pages", () => {
  expect(
    groupCandidates([
      { url: "https://www.acme.co.uk/", title: "A" },
      { url: "https://acme.co.uk/services", title: "A" },
      { url: "https://clutch.co/", title: "Directory" },
    ]),
  ).toHaveLength(1);
  expect(
    pageUrls(
      [
        "/contact",
        "https://evil.com/",
        "/privacy",
        "/brochure.pdf",
        "http://127.0.0.1/",
      ],
      "acme.co.uk",
      "https://acme.co.uk/",
    ),
  ).toEqual(["https://acme.co.uk/contact"]);
  expect(
    groupCandidates(
      Array.from({ length: 20 }, (_, i) => ({
        url: `https://company${i}.com/`,
        title: "A",
      })),
    ),
  ).toHaveLength(10);
});
it("treats an exclusion as a disqualifying proposition, not positive fit", () => {
  const criteria: Criterion[] = [
    { id: "positive", label: "Accounting", weight: 2, required: true },
    {
      id: "exclude",
      label: "Recruiter",
      weight: 0,
      required: true,
      kind: "exclusion",
    },
  ];
  const rows = [
    {
      criterionId: "positive",
      status: "supported",
      explanation: "Evidence",
      evidenceIds: [],
    },
    {
      criterionId: "exclude",
      status: "unknown",
      explanation: "Missing",
      evidenceIds: [],
    },
  ] as Parameters<typeof score>[1];
  expect(score(criteria, rows)).toMatchObject({
    qualification: "needs_review",
    fitScore: 100,
  });
  rows[1].status = "supported";
  expect(score(criteria, rows).qualification).toBe("excluded");
  rows[1].status = "contradicted";
  expect(score(criteria, rows).qualification).toBe("match");
});
it("keeps opposite verified assessments as a conflict and rejects cross-lead citations", () => {
  const c: Criterion[] = [
    { id: "location", label: "UK", required: true, weight: 2 },
  ];
  const source: SourceRecord = {
    _id: "a",
    runId: "r",
    leadId: "l",
    provider: "olostep",
    requestedUrl: "https://acme.com/",
    title: "A",
    content: "We are headquartered in the United Kingdom.",
    contentHash: "h",
    providerRequestId: "s",
    retrievedAt: "now",
    truncated: false,
  };
  const other = {
    ...source,
    _id: "b",
    content: "We are headquartered in France.",
  };
  const output = (
    s: SourceRecord,
    status: "supported" | "contradicted",
  ): Extraction => ({
    isCompanyWebsite: true,
    companyName: "",
    companyNameExcerpt: "",
    assessments: [
      {
        criterionId: "location",
        status,
        explanation: "As stated",
        quotes: [{ sourceId: s._id, excerpt: s.content }],
      },
    ],
  });
  const a = validateEvidence(
    c,
    output(source, "supported"),
    [source],
    "r",
    "l",
  );
  const b = validateEvidence(
    c,
    output(other, "contradicted"),
    [source, other],
    "r",
    "l",
  );
  const merged = mergeValidated(a, b);
  expect(merged.assessments[0].status).toBe("conflicting");
  expect(merged.evidence).toHaveLength(2);
  expect(score(c, merged.assessments).qualification).toBe("needs_review");
  expect(
    validateEvidence(
      c,
      output(other, "supported"),
      [{ ...other, leadId: "wrong" }],
      "r",
      "l",
    ).evidence,
  ).toHaveLength(0);
});
it("ranks qualification before score and uses domain for stable ties", () => {
  const values = [
    {
      qualification: "excluded" as const,
      fitScore: 100,
      evidenceCoverage: 100,
      canonicalDomain: "a.com",
    },
    {
      qualification: "match" as const,
      fitScore: 80,
      evidenceCoverage: 80,
      canonicalDomain: "c.com",
    },
    {
      qualification: "match" as const,
      fitScore: 80,
      evidenceCoverage: 80,
      canonicalDomain: "b.com",
    },
  ];
  expect(values.sort(compareLeads).map((v) => v.canonicalDomain)).toEqual([
    "b.com",
    "c.com",
    "a.com",
  ]);
});
