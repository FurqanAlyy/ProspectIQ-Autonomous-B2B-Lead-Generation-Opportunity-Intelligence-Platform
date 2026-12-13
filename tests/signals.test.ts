import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import type { SourceRecord } from "../lib/contracts";
import { detectSignals } from "../lib/intelligence/signals";
const icp = {
  offering: "Cloud infrastructure optimization services",
  industry: "Software",
  geography: "UK",
  geographyMode: "serves" as const,
  service: "",
  serviceRequired: false,
};
const excerpt = "We are hiring cloud engineers to join our team.";
const source: SourceRecord = {
  _id: "s",
  runId: "r",
  leadId: "l",
  provider: "olostep",
  providerRequestId: "p",
  title: "Careers",
  requestedUrl: "https://acme.com/careers",
  content: excerpt,
  contentHash: createHash("sha256").update(excerpt).digest("hex"),
  retrievedAt: "2026-12-13T00:00:00Z",
  truncated: false,
};
const candidate = { type: "hiring", sourceId: "s", excerpt };
it("separates exact observed statements from speculative sales opportunities", () => {
  const signals = detectSignals(
    [candidate],
    [source],
    "r",
    "l",
    "acme.com",
    icp,
  );
  expect(signals).toHaveLength(1);
  expect(signals[0]).toMatchObject({
    description: excerpt,
    interpretation: "hypothesis_not_confirmed_need",
    verification: "excerpt_and_provenance_validated",
  });
  expect(signals[0].potentialOpportunity).toContain("unconfirmed");
  expect(signals[0].evidence.url).toBe(source.requestedUrl);
});
it.each([
  { ...source, leadId: "other" },
  { ...source, runId: "other" },
  { ...source, requestedUrl: "https://other.com/" },
  { ...source, contentHash: "changed" },
])("rejects invalid source provenance", (s) =>
  expect(detectSignals([candidate], [s], "r", "l", "acme.com", icp)).toEqual(
    [],
  ),
);
it("rejects invented excerpts, duplicates and adoption inferred from hiring", () => {
  expect(
    detectSignals(
      [{ ...candidate, excerpt: "We are hiring hundreds of people." }],
      [source],
      "r",
      "l",
      "acme.com",
      icp,
    ),
  ).toEqual([]);
  expect(
    detectSignals([candidate, candidate], [source], "r", "l", "acme.com", icp),
  ).toHaveLength(1);
  expect(
    detectSignals(
      [{ ...candidate, type: "technology_adoption" }],
      [source],
      "r",
      "l",
      "acme.com",
      icp,
    ),
  ).toEqual([]);
});
it.each([
  "We are not hiring cloud engineers.",
  "We plan to announce a new product.",
])("rejects negated or planned developments", (content) => {
  const s = {
    ...source,
    content,
    contentHash: createHash("sha256").update(content).digest("hex"),
  };
  expect(
    detectSignals(
      [{ ...candidate, excerpt: content }],
      [s],
      "r",
      "l",
      "acme.com",
      icp,
    ),
  ).toEqual([]);
});
it.each([
  ["expansion", "We opened a new office in Manchester."],
  ["new_product_service", "We launched a new payroll service this month."],
  [
    "technology_adoption",
    "We migrated our infrastructure to a new cloud platform.",
  ],
  ["partnership", "We announced a partnership with a local university."],
  ["announcement", "We announced our annual customer conference."],
])("supports the %s signal category with exact evidence", (type, content) => {
  const s = {
    ...source,
    content,
    contentHash: createHash("sha256").update(content).digest("hex"),
  };
  expect(
    detectSignals(
      [{ type, sourceId: "s", excerpt: content }],
      [s],
      "r",
      "l",
      "acme.com",
      icp,
    )[0]?.type,
  ).toBe(type);
});
