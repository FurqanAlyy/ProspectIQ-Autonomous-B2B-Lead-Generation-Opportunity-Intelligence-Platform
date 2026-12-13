import { AppError } from "../config";
export async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<unknown> {
  const timeout = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      redirect: "error",
      cache: "no-store",
    });
    if (!response.ok) {
      const status = response.status;
      const message = [401, 402, 403].includes(status)
        ? "The research provider rejected the credentials or account quota. Check your server settings."
        : status === 429
          ? "The research provider is rate limited. Please retry later."
          : status === 503
            ? "The provider is temporarily unavailable (HTTP 503). Retry after a short delay; this response does not establish a credential or schema problem."
            : "The research provider could not complete this request.";
      throw new AppError(`PROVIDER_HTTP_${status}`, message, 502);
    }
    // Bound response memory even if the provider returns an unexpectedly large page.
    const reader = response.body?.getReader();
    if (!reader)
      throw new AppError(
        "PROVIDER_EMPTY",
        "The research provider returned an empty response.",
        502,
      );
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > 4_000_000) {
        await reader.cancel();
        throw new AppError(
          "PROVIDER_TOO_LARGE",
          "The provider response exceeded the safe size limit.",
          502,
        );
      }
      chunks.push(next.value);
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      throw new AppError(
        "PROVIDER_INVALID_JSON",
        "The provider returned an invalid response.",
        502,
      );
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (signal?.aborted || timeout.aborted)
      throw new AppError(
        "PROVIDER_TIMEOUT",
        "Research timed out. Please try another run.",
        504,
      );
    throw new AppError(
      "PROVIDER_NETWORK",
      "The research provider could not be reached.",
      502,
    );
  }
}
