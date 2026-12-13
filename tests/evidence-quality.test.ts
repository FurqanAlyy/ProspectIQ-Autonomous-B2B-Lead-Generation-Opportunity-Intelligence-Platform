import { expect, it } from "vitest";
import {
  normalizeCriteria,
  type SourceRecord,
  type Extraction,
} from "../lib/contracts";
import { validateEvidence, score } from "../lib/qualification";
import { explicitGeography } from "../lib/qualification/geography";
const criteria = normalizeCriteria({
  offering: "Automation for accountants",
  industry: "Accounting firms",
  geography: "United Kingdom",
  geographyMode: "serves",
  service: "Payroll services",
  serviceRequired: false,
});
// Exact excerpts supplied by the user from the saved Olostep audit, not new live research.
const cases = [
  {
    company: "1Office",
    text: "Help with accounting & bookkeeping in the UK | 1Office UK",
    geo: "supported",
    payroll: false,
    fit: 80,
  },
  {
    company: "ABM",
    text: "ABM Chartered Accountants provides secure and accurate outsourced payroll services for UK businesses.",
    geo: "supported",
    payroll: true,
    fit: 100,
  },
  {
    company: "Accounting People",
    text: "Accounting People provides a wide range of accounting, tax and business support services for companies, contractors, sole traders and growing organisations across London and the UK.",
    geo: "supported",
    payroll: true,
    fit: 100,
  },
  {
    company: "Ellacott Morris",
    text: "Ellacott Morris | Accountants for Businesses Across the UK",
    geo: "supported",
    payroll: true,
    fit: 100,
  },
  {
    company: "Nuvo",
    text: "UK Accountants for Tax, Payroll & HR | Nuvo Accountancy",
    geo: "unknown",
    payroll: true,
    fit: 60,
  },
];
it.each(cases)(
  "rechecks $company audit wording conservatively",
  ({ text, geo, payroll, fit }) => {
    const industry = text.includes("ABM")
      ? "ABM Chartered Accountants is leading accounting firm in Canary Wharf, London."
      : text;
    const payrollText = text.includes("Accounting People")
      ? "Payroll Reliable payroll support covering PAYE, payslips, HMRC submissions, workplace pensions, starters, leavers and payroll reporting."
      : text.includes("Ellacott")
        ? "Payroll | Ellacott Morris"
        : text;
    const source: SourceRecord = {
      _id: "source",
      runId: "run",
      leadId: "lead",
      provider: "olostep",
      requestedUrl: "https://example.com",
      title: "",
      content: [text, industry, payrollText].join("\n"),
      contentHash: "",
      providerRequestId: "scrape",
      retrievedAt: "now",
      truncated: false,
    };
    const extraction: Extraction = {
      isCompanyWebsite: true,
      companyName: "",
      companyNameExcerpt: "",
      assessments: criteria.map((c) => ({
        criterionId: c.id,
        status: c.id === "service" && !payroll ? "unknown" : "supported",
        explanation: "Uncited audit, compliance and company formation claims.",
        quotes:
          c.id === "service" && !payroll
            ? []
            : [
                {
                  sourceId: "source",
                  excerpt:
                    c.id === "industry"
                      ? industry
                      : c.id === "service"
                        ? payrollText
                        : text,
                },
              ],
      })),
    };
    const result = validateEvidence(
      criteria,
      extraction,
      [source],
      "run",
      "lead",
    );
    expect(result.assessments[1].status).toBe(geo);
    expect(
      result.assessments.map((a) => a.explanation).join(" "),
    ).not.toContain("Uncited");
    expect(score(criteria, result.assessments).fitScore).toBe(fit);
  },
);
it("requires explicit headquarters and rejects negated or unrelated location labels", () => {
  const h = { ...criteria[1], label: "Headquartered in United Kingdom" };
  expect(explicitGeography(h, ["Our office address is in the UK."])).toBe(
    false,
  );
  expect(explicitGeography(h, ["Our headquarters are in the UK."])).toBe(true);
  expect(
    explicitGeography(h, [
      "Our headquarters are in France and our UK branch is open.",
    ]),
  ).toBe(false);
  expect(
    explicitGeography(criteria[1], ["We do not serve customers in the UK."]),
  ).toBe(false);
  expect(
    explicitGeography(criteria[1], [
      "UK accountants serving customers in France.",
    ]),
  ).toBe(false);
});
