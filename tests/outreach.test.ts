import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import {
  composeOutreach,
  outreachGrounding,
  outreachPlanSchema,
} from "../lib/intelligence/outreach";
import {
  normalizeCriteria,
  type RunRecord,
  type LeadResult,
  type SourceRecord,
} from "../lib/contracts";
const icp = {
  offering: "Workflow automation software for accounting practices.",
  industry: "Accounting",
  geography: "UK",
  geographyMode: "serves" as const,
  service: "",
  serviceRequired: false,
};
const text = "We provide accounting services throughout the UK.";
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
const source: SourceRecord = {
  _id: "source",
  runId: "run",
  leadId: "lead",
  provider: "olostep",
  providerRequestId: "scrape",
  requestedUrl: "https://acme.com/",
  title: "Acme",
  content: text,
  contentHash: createHash("sha256").update(text).digest("hex"),
  retrievedAt: "2026-12-13T00:00:00Z",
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
  warnings: [],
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
      excerpt: text,
      verificationStatus: "verified",
    },
  ],
  outreachPlan: {
    sourceId: "source",
    excerpt: text,
    subject: "your_services",
    invitation: "discuss_relevance",
  },
};
it("generates grounded email, short LinkedIn message and public personalization explanation", () => {
  const draft = composeOutreach(run, lead, [source]);
  expect(draft.status).toBe("ready");
  expect(draft.email?.body).toContain(text);
  expect(draft.email?.body).toContain(icp.offering);
  expect(draft.linkedin!.connectionMessage.length).toBeLessThanOrEqual(300);
  expect(draft.personalization?.references[0]).toMatchObject({
    sourceId: "source",
    evidenceId: "e",
    url: source.requestedUrl,
  });
  expect(draft.limitation).toContain("No message has been sent");
});
it("withholds unsupported personalization and older runs without a model plan", () => {
  expect(
    composeOutreach(run, { ...lead, outreachPlan: undefined }, [source]),
  ).toMatchObject({ status: "withheld" });
  expect(
    composeOutreach(run, { ...lead, evidence: [] }, [source]).email,
  ).toBeUndefined();
});
it.each(["needs_review", "excluded", "low_fit"] as const)(
  "withholds drafts for %s",
  (qualification) =>
    expect(
      composeOutreach(run, { ...lead, qualification }, [source]).status,
    ).toBe("withheld"),
);
it.each([
  { ...source, leadId: "other" },
  { ...source, runId: "other" },
  { ...source, contentHash: "tampered" },
  { ...source, requestedUrl: "https://other.com/" },
])("rejects invalid source ownership and integrity", (s) =>
  expect(outreachGrounding(lead.outreachPlan, lead, [s])).toBeUndefined(),
);
it("rejects invented quotes, conflicting evidence and schema extensions", () => {
  expect(
    outreachGrounding(
      { ...lead.outreachPlan, excerpt: "You urgently need our software." },
      lead,
      [source],
    ),
  ).toBeUndefined();
  expect(
    outreachGrounding(
      lead.outreachPlan,
      {
        ...lead,
        assessments: lead.assessments.map((a) => ({
          ...a,
          status: "conflicting",
        })),
      },
      [source],
    ),
  ).toBeUndefined();
  expect(
    outreachPlanSchema.safeParse({
      ...lead.outreachPlan,
      body: "Invented buying intent",
    }).success,
  ).toBe(false);
});
it("never uses inferred opportunity text as a company fact", () => {
  const opportunity = {
    id: "o",
    companyId: "lead",
    type: "announcement" as const,
    description: text,
    evidence: {
      sourceId: "source",
      excerpt: text,
      url: source.requestedUrl,
      observedAt: source.retrievedAt,
    },
    potentialOpportunity: "Invented urgent need",
    suggestedApproach: "Sell immediately",
    interpretation: "hypothesis_not_confirmed_need" as const,
    verification: "excerpt_and_provenance_validated" as const,
    limitation: "Unverified need",
  };
  const draft = composeOutreach(
    run,
    { ...lead, evidence: [], opportunities: [opportunity] },
    [source],
  );
  expect(draft.status).toBe("ready");
  expect(JSON.stringify(draft)).not.toContain("Invented urgent need");
  expect(draft.personalization?.references[0].opportunityId).toBe("o");
});
