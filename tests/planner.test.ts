import { expect, it } from "vitest";
import { planResearch, type PlannerState } from "../lib/intelligence/planner";
const state = (): PlannerState => ({
  domain: "acme.com",
  criteria: [
    {
      id: "geography",
      label: "Serves customers in UK",
      required: true,
      weight: 2,
    },
  ],
  assessments: [
    {
      criterionId: "geography",
      status: "unknown",
      explanation: "Unknown",
      evidenceIds: [],
    },
  ],
  urls: ["https://acme.com/", "https://acme.com/contact"],
  attemptedUrls: ["https://acme.com/"],
  searches: 0,
  scrapes: 1,
  extractions: 1,
  newEvidence: false,
  steps: 0,
  budget: { search: 5, scrape: 12, extract: 8, remainingMs: 180000 },
});
it("chooses an observed contact page for geography before a paid search", () =>
  expect(planResearch(state())).toMatchObject({
    action: "scrape",
    target: "https://acme.com/contact",
    criterionIds: ["geography"],
  }));
it("chooses a different relevant page for missing services", () => {
  const s = state();
  s.criteria = [
    { id: "service", label: "Offers Payroll", required: true, weight: 2 },
  ];
  s.assessments = [];
  s.urls.push("https://acme.com/payroll");
  expect(planResearch(s).target).toBe("https://acme.com/payroll");
});
it("searches when mandatory gaps have no useful observed URL", () => {
  const s = state();
  s.urls = ["https://acme.com/"];
  expect(planResearch(s)).toMatchObject({ action: "search" });
});
it("does not repeat equivalent completed URLs or a completed search", () => {
  const s = state();
  s.attemptedUrls.push("https://www.acme.com/contact/");
  s.searches = 1;
  expect(planResearch(s).action).toBe("stop");
});
it.each(["time", "extract", "scrape", "iteration", "sufficient", "excluded"])(
  "stops for %s",
  (kind) => {
    const s = state();
    if (kind === "time") s.budget.remainingMs = 100;
    if (kind === "extract") s.extractions = 2;
    if (kind === "scrape") s.scrapes = 3;
    if (kind === "iteration") s.steps = 5;
    if (kind === "sufficient") s.assessments[0].status = "supported";
    if (kind === "excluded") s.assessments[0].status = "contradicted";
    expect(planResearch(s).action).toBe("stop");
  },
);
it("reassesses only newly saved content", () => {
  const s = state();
  s.newEvidence = true;
  expect(planResearch(s).action).toBe("assess");
  s.newEvidence = false;
  expect(planResearch(s).action).not.toBe("assess");
});
it("does not spend a search on an optional gap", () => {
  const s = state();
  s.criteria[0].required = false;
  s.urls = [];
  expect(planResearch(s).action).toBe("stop");
});
