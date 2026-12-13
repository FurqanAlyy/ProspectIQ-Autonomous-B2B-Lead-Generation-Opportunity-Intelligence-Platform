import type { RunView } from "../contracts";

const hints: Record<string, string> = {
  PROVIDER_HTTP_400:
    "The provider rejected the request. Check model/API parameter compatibility before retrying.",
  PROVIDER_HTTP_401: "Check the provider API key.",
  PROVIDER_HTTP_402:
    "Check the provider account credit balance and API access.",
  PROVIDER_HTTP_403:
    "Check provider API permissions, account restrictions, and key restrictions.",
  PROVIDER_HTTP_404:
    "Check that GEMINI_MODEL exists and is available to this API key through generateContent.",
  PROVIDER_HTTP_429:
    "Check the provider's quota and rate limits before retrying.",
  PROVIDER_HTTP_503:
    "The provider is temporarily unavailable. Retry with a bounded delay; check service status if it persists.",
  PROVIDER_TIMEOUT:
    "The request exceeded its timeout. Check latency before adjusting the bounded timeout.",
  PROVIDER_NETWORK: "The provider could not be reached from this environment.",
  GEMINI_EMPTY:
    "Gemini returned no usable candidate; inspect response handling or content blocking.",
  GEMINI_INCOMPLETE:
    "Gemini stopped before returning a usable assessment; investigate output limits or content blocking.",
  GEMINI_JSON:
    "Gemini returned invalid JSON despite structured-output configuration.",
  GEMINI_SCHEMA:
    "Gemini's assessment failed local validation; inspect field constraints before retrying.",
  MODEL_INVALID: "Use the model name only, without a URL or models/ prefix.",
};

// Deliberately omit profile text, page content, model output, credentials, and raw provider errors.
export function summarizeRun(view: RunView) {
  return {
    runId: view.run._id,
    status: view.run.status,
    ...(view.run.progress ? { progress: view.run.progress } : {}),
    leads: view.leads.length,
    evidence: view.leads.reduce(
      (count, lead) => count + lead.evidence.length,
      0,
    ),
    completedOperations: view.operations
      .filter((op) => op.status === "completed")
      .map((op) => `${op.provider}:${op.type}`),
    operations: view.operations.map((op) => ({
      provider: op.provider,
      type: op.type,
      status: op.status,
      ...(op.finishedAt
        ? { durationMs: Date.parse(op.finishedAt) - Date.parse(op.startedAt) }
        : {}),
      ...(op.errorCode
        ? {
            errorCode: op.errorCode,
            nextStep:
              hints[op.errorCode] ||
              "Review the provider operation error code before retrying.",
          }
        : {}),
    })),
  };
}
