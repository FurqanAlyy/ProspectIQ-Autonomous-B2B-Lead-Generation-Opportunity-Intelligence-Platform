import { expect, it } from "vitest";
import type { RunView } from "../lib/contracts";
import { summarizeRun } from "../lib/diagnostics/run-summary";

it("exposes the failed operation and safe next step without exposing research payloads", () => {
  const view: RunView = {
    run: {
      _id: "run",
      status: "partial",
      stage: "finalizing",
      createdAt: "2026-12-12T00:00:00Z",
      warnings: ["private warning"],
      criteria: [],
      icp: {
        offering: "private seller offering",
        industry: "private industry",
        geography: "UK",
        geographyMode: "serves",
        service: "",
        serviceRequired: false,
      },
    },
    leads: [],
    sources: [],
    operations: [
      {
        _id: "search",
        runId: "run",
        provider: "olostep",
        type: "search",
        status: "completed",
        startedAt: "2026-12-12T00:00:00Z",
        finishedAt: "2026-12-12T00:00:01Z",
      },
      {
        _id: "model",
        runId: "run",
        provider: "gemini",
        type: "extract",
        status: "failed",
        errorCode: "PROVIDER_HTTP_404",
        startedAt: "2026-12-12T00:00:02Z",
        finishedAt: "2026-12-12T00:00:03Z",
      },
    ],
  };
  const result = summarizeRun(view);
  expect(result.completedOperations).toEqual(["olostep:search"]);
  expect(result.operations[1]).toMatchObject({
    provider: "gemini",
    errorCode: "PROVIDER_HTTP_404",
    durationMs: 1000,
  });
  expect(result.operations[1].nextStep).toContain("GEMINI_MODEL");
  expect(JSON.stringify(result)).not.toContain("private");
  expect(result).not.toHaveProperty("sources");
  expect(result).not.toHaveProperty("icp");
});

import { smokeError } from "../lib/diagnostics/smoke-error";
it("classifies database failures without leaking driver details", () => {
  const error = Object.assign(new Error("mongodb://user:secret@host/private"), {
    code: 85,
    name: "MongoServerError",
  });
  expect(smokeError(error).code).toBe("MONGODB_INDEX_OPTIONS_CONFLICT");
  expect(JSON.stringify(smokeError(error))).not.toContain("secret");
  expect(
    JSON.stringify(
      smokeError({
        name: "private-secret",
        code: "private-secret",
        message: "private-secret",
      }),
    ),
  ).not.toContain("private-secret");
});
