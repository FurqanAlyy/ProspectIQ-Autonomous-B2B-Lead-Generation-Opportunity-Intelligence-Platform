import { describe, it, expect, vi } from "vitest";
import {
  normalizeCriteria,
  icpSchema,
  type Extraction,
  type IcpInput,
  type RunRecord,
  type SourceRecord,
  type LeadResult,
  type Operation,
} from "../lib/contracts";
import { validateEvidence, score } from "../lib/qualification";
import { executeResearch } from "../lib/pipeline/research";
import { AppError } from "../lib/config";
import { candidateDomain, publicUrl } from "../lib/pipeline/urls";
import type { ResearchStore } from "../lib/db/repository";
const icp: IcpInput = {
  offering: "Workflow automation for accounting businesses.",
  industry: "Accountants",
  geography: "United Kingdom",
  geographyMode: "serves",
  service: "Payroll",
  serviceRequired: false,
};
const criteria = normalizeCriteria(icp);
const text =
  "Acme Accountants provides accounting services to businesses across the United Kingdom. We offer payroll services.";
const source: SourceRecord = {
  _id: "source",
  runId: "run",
  leadId: "lead",
  provider: "olostep",
  requestedUrl: "https://acme.co.uk/",
  content: text,
  title: "Acme Accountants",
  contentHash: "hash",
  retrievedAt: "2026-12-12T00:00:00Z",
  providerRequestId: "scrape_test",
  truncated: false,
};
function extraction(sourceId = "source"): Extraction {
  return {
    isCompanyWebsite: true,
    companyName: "Acme Accountants",
    companyNameExcerpt: text,
    assessments: criteria.map((c) => ({
      criterionId: c.id,
      status: "supported",
      explanation: "The company explicitly describes this criterion.",
      quotes: [{ sourceId, excerpt: text }],
    })),
  };
}
function store() {
  const results = {
    leads: [] as LeadResult[],
    sources: [] as SourceRecord[],
    operations: [] as Operation[],
    status: "",
    error: "",
  };
  const repository: ResearchStore = {
    setStage: vi.fn(async () => {}),
    saveSource: async (s) => {
      results.sources.push(s);
    },
    saveLead: async (l) => {
      results.leads = [...results.leads.filter((old) => old._id !== l._id), l];
    },
    saveOperation: async (operation) => {
      results.operations = [
        ...results.operations.filter((o) => o._id !== operation._id),
        operation,
      ];
    },
    finish: async (_id, status, _warnings, error) => {
      results.status = status;
      results.error = error || "";
    },
  };
  return { results, repository };
}
const run: RunRecord = {
  _id: "run",
  requestKey: "key",
  payloadHash: "hash",
  icp,
  criteria,
  status: "running",
  stage: "discovering",
  createdAt: "2026-12-12T00:00:00Z",
  warnings: [],
};
const web = () => ({
  search: vi.fn(async () => ({
    id: "search_test",
    links: [{ url: "https://acme.co.uk/", title: "Acme" }],
  })),
  scrape: vi.fn(async () => ({
    id: "scrape_test",
    content: text,
    title: "Acme",
  })),
});

describe("profile validation", () => {
  it("rejects incomplete inputs and unknown fields before provider calls", () => {
    expect(icpSchema.safeParse({ ...icp, industry: "" }).success).toBe(false);
    expect(icpSchema.safeParse({ ...icp, secret: "field" }).success).toBe(
      false,
    );
  });
});
describe("evidence and qualification", () => {
  it("does not remove unknown preferences from the score denominator", () => {
    const checked = validateEvidence(
      criteria,
      extraction(),
      source,
      "run",
      "lead",
    );
    checked.assessments[2] = {
      criterionId: "service",
      status: "unknown",
      explanation: "Unknown",
      evidenceIds: [],
    };
    expect(score(criteria, checked.assessments)).toEqual({
      fitScore: 80,
      evidenceCoverage: 80,
      qualification: "match",
    });
  });
  it("requires review for missing mandatory evidence", () => {
    const output = extraction();
    output.assessments[1].quotes = [
      { sourceId: "source", excerpt: "A made-up quote about geography" },
    ];
    const checked = validateEvidence(criteria, output, source, "run", "lead");
    expect(checked.assessments[1].status).toBe("unknown");
    expect(checked.assessments[1].evidenceIds).toEqual([]);
    expect(score(criteria, checked.assessments).qualification).toBe(
      "needs_review",
    );
  });
  it("excludes an explicitly contradicted mandatory criterion", () => {
    const checked = validateEvidence(
      criteria,
      extraction(),
      source,
      "run",
      "lead",
    );
    checked.assessments[1].status = "contradicted";
    expect(score(criteria, checked.assessments).qualification).toBe("excluded");
  });
  it("rejects evidence belonging to another lead or run", () => {
    for (const wrong of [
      { ...source, leadId: "other" },
      { ...source, runId: "other" },
    ]) {
      expect(
        validateEvidence(criteria, extraction(), wrong, "run", "lead").evidence,
      ).toHaveLength(0);
    }
  });
  it("rejects invented source IDs and duplicate criteria", () => {
    const output = extraction("invented");
    output.assessments.push(output.assessments[0]);
    expect(
      validateEvidence(
        criteria,
        output,
        source,
        "run",
        "lead",
      ).assessments.every((a) => a.status === "unknown"),
    ).toBe(true);
  });
  it("does not accept conflicting status without two distinct excerpts", () => {
    const output = extraction();
    output.assessments[0].status = "conflicting";
    output.assessments[0].quotes.push(output.assessments[0].quotes[0]);
    expect(
      validateEvidence(criteria, output, source, "run", "lead").assessments[0]
        .status,
    ).toBe("unknown");
  });
});
describe("URL selection", () => {
  it("normalizes multi-part domains and rejects directories", () => {
    expect(
      candidateDomain("https://www.acme.co.uk/services?utm_source=test"),
    ).toBe("acme.co.uk");
    expect(candidateDomain("https://clutch.co/accountants")).toBeNull();
    expect(publicUrl("https://acme.co.uk/?utm_source=track")?.href).toBe(
      "https://acme.co.uk/",
    );
  });
  it.each([
    "http://127.0.0.1",
    "http://[::1]/",
    "http://localhost",
    "file:///etc/passwd",
    "https://user:pass@acme.com/",
    "http://169.254.169.254/",
    "http://2130706433/",
  ])("rejects unsafe URL %s", (url) => expect(publicUrl(url)).toBeNull());
});
describe("one-company research pipeline", () => {
  it("uses Search then Scrape and saves evidence before a result", async () => {
    const { results, repository } = store();
    const provider = web();
    await executeResearch(run, {
      store: repository,
      web: provider,
      extract: async (_icp, _criteria, page) => ({
        extraction: extraction(page[0]._id),
        id: "gemini_test",
      }),
    });
    expect(provider.search).toHaveBeenCalledTimes(3);
    expect(provider.scrape).toHaveBeenCalledOnce();
    expect(results.status).toBe("completed");
    expect(results.leads[0].qualification).toBe("match");
    expect(results.sources[0].providerRequestId).toBe("scrape_test");
    expect(results.operations.map((o) => o.type)).toEqual([
      "search",
      "search",
      "search",
      "scrape",
      "extract",
    ]);
    expect(results.operations.every((o) => o.status === "completed")).toBe(
      true,
    );
    expect(results.leads[0].evidence.length).toBe(3);
  });
  it("preserves source-backed unknown results when Gemini fails", async () => {
    const { results, repository } = store();
    await executeResearch(run, {
      store: repository,
      web: web(),
      extract: async () => {
        throw new AppError("GEMINI_EMPTY", "Assessment unavailable.");
      },
    });
    expect(results.status).toBe("partial");
    expect(results.sources).toHaveLength(1);
    expect(results.leads[0].qualification).toBe("needs_review");
    expect(results.leads[0].evidence).toHaveLength(0);
  });
  it("completes an empty search without hallucinating a lead", async () => {
    const { results, repository } = store();
    const provider = web();
    provider.search.mockResolvedValue({ id: "empty", links: [] });
    await executeResearch(run, {
      store: repository,
      web: provider,
      extract: vi.fn(),
    });
    expect(results.status).toBe("completed");
    expect(results.leads).toHaveLength(0);
    expect(provider.scrape).not.toHaveBeenCalled();
  });
  it("reports a failed Olostep call without falling back to generated companies", async () => {
    const { results, repository } = store();
    const provider = web();
    provider.search.mockRejectedValue(
      new AppError("PROVIDER_HTTP_402", "Provider quota unavailable."),
    );
    const model = vi.fn();
    await executeResearch(run, {
      store: repository,
      web: provider,
      extract: model,
    });
    expect(results.status).toBe("failed");
    expect(results.leads).toHaveLength(0);
    expect(model).not.toHaveBeenCalled();
    expect(results.operations[0].errorCode).toBe("PROVIDER_HTTP_402");
  });
  it("does not promote a directory to a company", async () => {
    const { results, repository } = store();
    await executeResearch(run, {
      store: repository,
      web: web(),
      extract: async () => ({
        extraction: { ...extraction(), isCompanyWebsite: false },
      }),
    });
    expect(results.status).toBe("completed");
    expect(results.leads).toHaveLength(0);
  });
});

describe("multi-company research", () => {
  it("deduplicates domains, caps five companies and isolates scrape failures", async () => {
    const { results, repository } = store();
    let active = 0,
      max = 0;
    const provider = {
      search: vi.fn(async () => ({
        id: "search",
        links: Array.from({ length: 14 }, (_, i) => ({
          url: `https://company${i % 7}.com/`,
          title: "Company",
        })),
      })),
      scrape: vi.fn(async (url: string) => {
        active++;
        max = Math.max(max, active);
        await new Promise((resolve) => setTimeout(resolve, 2));
        active--;
        if (url.includes("company0"))
          throw new AppError("PROVIDER_HTTP_503", "Unavailable");
        return { id: "scrape", content: text, title: "Company" };
      }),
    };
    await executeResearch(run, {
      store: repository,
      web: provider,
      extract: async (_i, _c, pages) => ({
        extraction: extraction(pages[0]._id),
      }),
    });
    expect(results.status).toBe("partial");
    expect(results.leads).toHaveLength(5);
    const incomplete = results.leads.find((lead) => lead.evidence.length === 0);
    expect(incomplete?.qualification).toBe("needs_review");
    expect(incomplete?.assessments.every((row) => row.status === "unknown")).toBe(true);
    expect(incomplete?.warnings.some((warning) => warning.includes("Research incomplete"))).toBe(true);
    expect(provider.scrape).toHaveBeenCalledTimes(5);
    expect(max).toBeLessThanOrEqual(3);
    expect(new Set(results.leads.map((l) => l.canonicalDomain)).size).toBe(5);
  });
  it("follows missing required evidence with same-domain search and preserves initial results", async () => {
    const { results, repository } = store();
    let calls = 0;
    const provider = {
      search: vi.fn(
        async (
          _query: string,
          _signal: AbortSignal,
          options?: { includeDomains?: string[] },
        ) => ({
          id: "search",
          links: options
            ? [
                { url: "https://evil.com/contact", title: "Wrong" },
                { url: "https://acme.co.uk/contact", title: "Contact" },
              ]
            : [{ url: "https://acme.co.uk/", title: "Acme" }],
        }),
      ),
      scrape: vi.fn(async (_url: string) => ({
        id: "scrape",
        content: text,
        title: "Acme",
      })),
    };
    await executeResearch(run, {
      store: repository,
      web: provider,
      extract: async (_i, _c, pages) => {
        calls++;
        const output = extraction(pages[0]._id);
        if (calls === 1)
          output.assessments[1] = {
            ...output.assessments[1],
            status: "unknown",
            quotes: [],
          };
        return { extraction: output };
      },
    });
    expect(calls).toBe(2);
    expect(provider.search).toHaveBeenCalledTimes(4);
    expect(provider.scrape.mock.calls.map((c) => c[0])).toEqual([
      "https://acme.co.uk/",
      "https://acme.co.uk/contact",
    ]);
    expect(results.sources).toHaveLength(2);
    expect(results.leads).toHaveLength(1);
    expect(results.leads[0].qualification).toBe("match");
  });
  it("respects cancellation before any provider request", async () => {
    const { results, repository } = store();
    const provider = web();
    const abort = new AbortController();
    abort.abort();
    await executeResearch(run, {
      store: repository,
      web: provider,
      extract: vi.fn(),
      signal: abort.signal,
    });
    expect(provider.search).not.toHaveBeenCalled();
    expect(results.status).toBe("failed");
  });
});

it("bounds full five-company follow-up work to 8 searches, 15 scrapes and 10 assessments", async () => {
  const { results, repository } = store();
  const provider = {
    search: vi.fn(
      async (
        _q: string,
        _s: AbortSignal,
        options?: { includeDomains?: string[] },
      ) => ({
        id: "search",
        links: options
          ? [
              {
                url: `https://${options.includeDomains![0]}/contact`,
                title: "Contact",
              },
            ]
          : Array.from({ length: 5 }, (_, i) => ({
              url: `https://firm${i}.com/`,
              title: "Firm",
            })),
      }),
    ),
    scrape: vi.fn(async (url: string) => ({
      id: "scrape",
      content: text,
      title: "Firm",
      links: [new URL("/about", url).href],
    })),
  };
  const extract = vi.fn(
    async (_i: IcpInput, _c: typeof criteria, pages: SourceRecord[]) => {
      const output = extraction(pages[0]._id);
      output.assessments[1] = {
        ...output.assessments[1],
        status: "unknown",
        quotes: [],
      };
      return { extraction: output };
    },
  );
  await executeResearch(run, { store: repository, web: provider, extract });
  expect(provider.search).toHaveBeenCalledTimes(8);
  expect(provider.scrape).toHaveBeenCalledTimes(15);
  expect(extract).toHaveBeenCalledTimes(10);
  expect(results.leads).toHaveLength(5);
  expect(results.sources).toHaveLength(15);
  expect(results.leads.every((l) => l.qualification === "needs_review")).toBe(
    true,
  );
  for (const lead of results.leads)
    expect(
      lead.evidence.every((e) =>
        results.sources.some(
          (s) => s._id === e.sourceId && s.leadId === lead._id,
        ),
      ),
    ).toBe(true);
});

it("recovers one transient Gemini failure within the same two-request allowance", async () => {
  const { results, repository } = store();
  let attempts = 0;
  await executeResearch(run, {
    store: repository,
    web: web(),
    extract: async (_i, _c, pages) => {
      attempts++;
      if (attempts === 1)
        throw new AppError("PROVIDER_HTTP_503", "Temporarily unavailable");
      return { extraction: extraction(pages[0]._id) };
    },
  });
  expect(attempts).toBe(2);
  expect(results.status).toBe("completed");
  expect(results.leads[0].evidence).toHaveLength(3);
  expect(
    results.operations.filter((o) => o.type === "extract").map((o) => o.status),
  ).toEqual(["failed", "completed"]);
});
it("stops after two transient failures and retains unknown results", async () => {
  const { results, repository } = store();
  const extract = vi.fn(async () => {
    throw new AppError("PROVIDER_HTTP_503", "Unavailable");
  });
  await executeResearch(run, { store: repository, web: web(), extract });
  expect(extract).toHaveBeenCalledTimes(2);
  expect(results.status).toBe("partial");
  expect(results.leads).toHaveLength(1);
});
it("retains verified initial evidence when follow-up extraction fails", async () => {
  const { results, repository } = store();
  let attempts = 0;
  const provider = {
    search: async (
      _q: string,
      _s: AbortSignal,
      options?: { includeDomains?: string[] },
    ) => ({
      id: "s",
      links: [
        {
          url: options ? "https://acme.co.uk/contact" : "https://acme.co.uk/",
          title: "Acme",
        },
      ],
    }),
    scrape: async () => ({ id: "p", content: text, title: "Acme" }),
  };
  await executeResearch(run, {
    store: repository,
    web: provider,
    extract: async (_i, _c, pages) => {
      attempts++;
      if (attempts === 2)
        throw new AppError("PROVIDER_HTTP_503", "Unavailable");
      const output = extraction(pages[0]._id);
      output.assessments[1] = {
        ...output.assessments[1],
        status: "unknown",
        quotes: [],
      };
      return { extraction: output };
    },
  });
  expect(attempts).toBe(2);
  expect(results.status).toBe("partial");
  expect(results.leads[0].evidence).toHaveLength(2);
  expect(results.leads[0].assessments[0].status).toBe("supported");
});

it("does not retry a timeout when less than a full request budget remains", async () => {
  const { results, repository } = store();
  const now = Date.now();
  let clock: ReturnType<typeof vi.spyOn> | undefined;
  const extract = vi.fn(async () => {
    clock = vi.spyOn(Date, "now").mockReturnValue(now + 160_000);
    throw new AppError("PROVIDER_TIMEOUT", "Timed out");
  });
  try {
    await executeResearch(run, { store: repository, web: web(), extract });
    expect(extract).toHaveBeenCalledOnce();
    expect(results.status).toBe("partial");
  } finally {
    clock?.mockRestore();
  }
});

it("persists adaptive decisions and grounded opportunity signals in the existing lead record", async () => {
  const { results, repository } = store();
  const provider = web();
  const hiring = "We are hiring cloud engineers to join our team.";
  provider.scrape.mockResolvedValue({
    id: "scrape_test",
    content: text + " " + hiring,
    title: "Acme",
  });
  await executeResearch(run, {
    store: repository,
    web: provider,
    extract: async (_i, _c, pages) => ({
      extraction: {
        ...extraction(pages[0]._id),
        signals: [{ type: "hiring", sourceId: pages[0]._id, excerpt: hiring }],
      },
    }),
  });
  expect(results.status).toBe("completed");
  expect(results.leads[0].opportunities).toHaveLength(1);
  expect(results.leads[0].researchDecisions?.at(-1)).toMatchObject({
    action: "stop",
    status: "completed",
  });
  expect(results.leads[0].opportunities?.[0].interpretation).toBe(
    "hypothesis_not_confirmed_need",
  );
  expect(provider.search).toHaveBeenCalledTimes(3);
});
