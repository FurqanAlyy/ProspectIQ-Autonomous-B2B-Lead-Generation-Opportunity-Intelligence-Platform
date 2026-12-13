import { expect, it, vi } from "vitest";
import { retryableExtraction, retryDelay } from "../lib/pipeline/retry";
import { assessmentContent } from "../lib/providers/gemini";
import { AppError } from "../lib/config";
it("only retries the specified transient errors", () => {
  for (const code of ["PROVIDER_HTTP_503", "PROVIDER_TIMEOUT"])
    expect(retryableExtraction(new AppError(code, "safe"))).toBe(true);
  for (const code of [
    "PROVIDER_HTTP_401",
    "PROVIDER_HTTP_429",
    "GEMINI_SCHEMA",
    "RUN_TIMEOUT",
  ])
    expect(retryableExtraction(new AppError(code, "safe"))).toBe(false);
});
it("cancels backoff immediately on run cancellation", async () => {
  const controller = new AbortController();
  controller.abort();
  await expect(retryDelay(controller.signal)).rejects.toMatchObject({
    name: "AbortError",
  });
});
it("bounds model input while preserving exact head and footer text", () => {
  const original = "A".repeat(6500) + "B".repeat(6100) + "C".repeat(2400);
  const reduced = assessmentContent(original);
  expect(reduced.length).toBeLessThan(9000);
  expect(reduced.startsWith("A".repeat(6500))).toBe(true);
  expect(reduced.endsWith("C".repeat(2400))).toBe(true);
  expect(assessmentContent("short text")).toBe("short text");
});
