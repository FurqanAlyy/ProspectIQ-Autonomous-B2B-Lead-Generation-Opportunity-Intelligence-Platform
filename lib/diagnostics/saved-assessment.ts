import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import type { RunRecord, SourceRecord } from "../contracts";
import { terminal } from "../contracts";
import { AppError } from "../config";
import type { Extractor } from "../providers/gemini";
import { score, validateEvidence } from "../qualification";

// Diagnostic only: immutable inputs, at most two calls on HTTP 503, no writes.
export async function assessSavedSource(
  run: RunRecord,
  source: SourceRecord,
  extract: Extractor,
) {
  if (!terminal(run.status))
    throw new AppError(
      "RUN_ACTIVE",
      "Wait for the original run to finish before testing its saved source.",
    );
  if (
    source.runId !== run._id ||
    source.provider !== "olostep" ||
    !source.providerRequestId ||
    !source.content.trim() ||
    source.content.length > 15_000 ||
    createHash("sha256").update(source.content).digest("hex") !==
      source.contentHash
  ) {
    throw new AppError(
      "SAVED_SOURCE_INVALID",
      "The saved source failed ownership or integrity validation. No Gemini call was made.",
    );
  }
  const startedAt = Date.now();
  const signal = AbortSignal.timeout(120_000);
  let attempts = 1;
  let result: Awaited<ReturnType<Extractor>>;
  try {
    result = await extract(run.icp, run.criteria, [source], signal);
  } catch (error) {
    // Only retry a confirmed transient 503. Do not retry ambiguous timeouts,
    // authentication errors, invalid output, or depleted quota automatically.
    if (
      !(error instanceof AppError) ||
      error.code !== "PROVIDER_HTTP_503" ||
      signal.aborted
    )
      throw error;
    try {
      await delay(2000 + Math.floor(Math.random() * 1000), undefined, {
        signal,
      });
    } catch {
      throw new AppError(
        "PROVIDER_TIMEOUT",
        "The two-minute diagnostic budget expired before retrying.",
        504,
      );
    }
    attempts = 2;
    try {
      result = await extract(run.icp, run.criteria, [source], signal);
    } catch (retryError) {
      if (
        retryError instanceof AppError &&
        retryError.code === "PROVIDER_HTTP_503"
      ) {
        throw new AppError(
          "PROVIDER_HTTP_503",
          "Gemini returned HTTP 503 on both attempts. Stop retrying for now and check provider availability; the saved Olostep source is unchanged.",
          503,
        );
      }
      throw retryError;
    }
  }
  if (!result.extraction.isCompanyWebsite)
    throw new AppError(
      "NOT_COMPANY_WEBSITE",
      "The saved page was assessed as a directory or non-company page. It cannot establish a company match.",
    );
  const checked = validateEvidence(
    run.criteria,
    result.extraction,
    source,
    run._id,
    source.leadId,
  );
  return {
    originalRunId: run._id,
    savedRunUnchanged: true,
    reusedOlostepSource: true,
    sourceRetrievedAt: source.retrievedAt,
    gemini: "completed",
    attempts,
    durationMs: Date.now() - startedAt,
    evidence: checked.evidence.length,
    ...score(run.criteria, checked.assessments),
    criteria: checked.assessments.map((a) => ({
      criterionId: a.criterionId,
      status: a.status,
    })),
    evidenceValidationWarnings: checked.warnings.length,
  };
}
