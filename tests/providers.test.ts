import { afterEach, describe, expect, it, vi } from "vitest";
import { olostep } from "../lib/providers/olostep";
import { postJson } from "../lib/providers/http";
import { gemini } from "../lib/providers/gemini";
import { normalizeCriteria, type SourceRecord } from "../lib/contracts";
const signal = new AbortController().signal;
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
function reply(value: unknown, status = 200) {
  const mock = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify(value), { status }));
  vi.stubGlobal("fetch", mock);
  return mock;
}
describe("Olostep REST adapter", () => {
  it("uses bearer authentication and explicit Search without automatic scrapes", async () => {
    vi.stubEnv("OLOSTEP_API_KEY", "test-secret");
    const fetcher = reply({
      id: "search_test",
      result: { links: [{ url: "https://acme.com", title: "Acme" }] },
    });
    expect(
      (await olostep.search("Accounting firms", signal)).links,
    ).toHaveLength(1);
    const [url, options] = fetcher.mock.calls[0];
    expect(url).toBe("https://api.olostep.com/v1/searches");
    expect(options.headers.Authorization).toBe("Bearer test-secret");
    expect(JSON.parse(options.body)).toEqual({
      query: "Accounting firms",
      limit: 10,
    });
  });
  it("parses nested scrape content and retains the provider ID", async () => {
    vi.stubEnv("OLOSTEP_API_KEY", "test-secret");
    const fetcher = reply({
      id: "scrape_test",
      result: {
        markdown_content: "Company content long enough for qualification.",
        page_metadata: { status_code: 200, title: "Acme" },
      },
    });
    expect(await olostep.scrape("https://acme.com", signal)).toMatchObject({
      id: "scrape_test",
      title: "Acme",
    });
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({
      url_to_scrape: "https://acme.com",
      formats: ["markdown"],
    });
  });
  it("rejects target error pages even when Olostep returns HTTP 200", async () => {
    vi.stubEnv("OLOSTEP_API_KEY", "test-secret");
    reply({
      id: "scrape_test",
      result: {
        markdown_content: "This page is not available, please try again later.",
        page_metadata: { status_code: 403 },
      },
    });
    await expect(
      olostep.scrape("https://acme.com", signal),
    ).rejects.toMatchObject({ code: "SOURCE_UNAVAILABLE" });
  });
  it("does not accept SDK-style response fields as raw REST data", async () => {
    vi.stubEnv("OLOSTEP_API_KEY", "test-secret");
    reply({ id: "search_test", links: [] });
    await expect(
      olostep.search("Accounting firms", signal),
    ).rejects.toMatchObject({ code: "OLOSTEP_SEARCH_SCHEMA" });
  });
  it("redacts provider bodies from errors and does not automatically retry paid calls", async () => {
    const fetcher = reply(
      { error: "Sensitive account details and test-secret" },
      402,
    );
    await expect(
      postJson("https://api.olostep.com/v1/searches", {}, {}, 1000),
    ).rejects.toMatchObject({ code: "PROVIDER_HTTP_402" });
    expect(fetcher).toHaveBeenCalledOnce();
  });
});
describe("Gemini final-output handling", () => {
  it("uses supplied content only and ignores thought parts", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-secret");
    vi.stubEnv("GEMINI_MODEL", "test-model");
    const output = {
      isCompanyWebsite: true,
      companyName: "",
      companyNameExcerpt: "",
      assessments: [],
    };
    const fetcher = reply({
      responseId: "model_test",
      candidates: [
        {
          finishReason: "STOP",
          content: {
            parts: [
              { thought: true, text: "Do not persist this internal part." },
              { text: JSON.stringify(output) },
            ],
          },
        },
      ],
    });
    const icp = {
      offering: "Workflow software for firms",
      industry: "Accounting firms",
      geography: "UK",
      geographyMode: "serves" as const,
      service: "",
      serviceRequired: false,
    };
    const source: SourceRecord = {
      _id: "source",
      runId: "run",
      leadId: "lead",
      provider: "olostep",
      requestedUrl: "https://acme.com",
      title: "",
      content: "Source text",
      contentHash: "hash",
      retrievedAt: "now",
      providerRequestId: "scrape_test",
      truncated: false,
    };
    expect(await gemini(icp, normalizeCriteria(icp), [source], signal)).toEqual(
      {
        id: "model_test",
        extraction: output,
      },
    );
    const payload = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(payload.tools).toBeUndefined();
    expect(payload.generationConfig.responseMimeType).toBe("application/json");
    expect(payload.contents[0].parts[0].text).toContain("Source text");
  });
});

it("uses a bounded 90-second Gemini request and LOW thinking for Gemini 3.8 Flash", async () => {
  vi.stubEnv("GEMINI_API_KEY", "test-secret");
  vi.stubEnv("GEMINI_MODEL", "gemini-3.8-flash");
  const timeouts = vi.spyOn(AbortSignal, "timeout");
  try {
    const output = {
      isCompanyWebsite: true,
      companyName: "",
      companyNameExcerpt: "",
      assessments: [],
    };
    const fetcher = reply({
      candidates: [
        {
          finishReason: "STOP",
          content: { parts: [{ text: JSON.stringify(output) }] },
        },
      ],
    });
    const icp = {
      offering: "Workflow software for firms",
      industry: "Accounting",
      geography: "UK",
      geographyMode: "serves" as const,
      service: "",
      serviceRequired: false,
    };
    const source: SourceRecord = {
      _id: "source",
      runId: "run",
      leadId: "lead",
      provider: "olostep",
      requestedUrl: "https://example.com",
      title: "",
      content: "Source text",
      contentHash: "hash",
      retrievedAt: "now",
      providerRequestId: "scrape_test",
      truncated: false,
    };
    await gemini(icp, normalizeCriteria(icp), [source], signal);
    expect(timeouts).toHaveBeenCalledWith(90_000);
    expect(
      JSON.parse(fetcher.mock.calls[0][1].body).generationConfig.thinkingConfig,
    ).toEqual({ thinkingLevel: "LOW", includeThoughts: false });
  } finally {
    timeouts.mockRestore();
  }
});

it("still honors a caller abort before the longer provider timeout", async () => {
  const caller = new AbortController();
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (_url: string, options: RequestInit) =>
        new Promise((_resolve, reject) => {
          options.signal!.addEventListener(
            "abort",
            () => reject(new Error("aborted")),
            { once: true },
          );
        }),
    ),
  );
  const request = postJson(
    "https://generativelanguage.googleapis.com/test",
    {},
    {},
    90_000,
    caller.signal,
  );
  caller.abort();
  await expect(request).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT" });
});

it("rejects oversized responses before parsing them", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue(new Response("x".repeat(4_000_001)));
  vi.stubGlobal("fetch", fetcher);
  await expect(
    postJson("https://api.olostep.com/test", {}, {}, 1000),
  ).rejects.toMatchObject({ code: "PROVIDER_TOO_LARGE" });
  expect(fetcher).toHaveBeenCalledOnce();
});
it("does not accept malformed JSON responses", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("not json")));
  await expect(
    postJson("https://api.olostep.com/test", {}, {}, 1000),
  ).rejects.toMatchObject({ code: "PROVIDER_INVALID_JSON" });
});
