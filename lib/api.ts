import { NextResponse } from "next/server";
import { AppError, safeError } from "./config";
export const json = (value: unknown, status = 200) =>
  NextResponse.json(value, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
export function apiError(error: unknown) {
  const safe = safeError(error);
  return json(
    { error: safe.message, code: safe.code },
    error instanceof AppError ? error.status : 503,
  );
}
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return;
  let expected: URL;
  try {
    const forwardedHost = request.headers
      .get("x-forwarded-host")
      ?.split(",")[0]
      ?.trim();
    const host = forwardedHost || request.headers.get("host");
    const forwardedProto = request.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim();
    const scheme = forwardedProto || new URL(request.url).protocol.slice(0, -1);
    expected = host ? new URL(`${scheme}://${host}`) : new URL(request.url);
    const received = new URL(origin);
    if (received.origin !== expected.origin)
      throw new AppError(
        "ORIGIN_REJECTED",
        "This request must originate from the application.",
        403,
      );
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      "ORIGIN_REJECTED",
      "This request must originate from the application.",
      403,
    );
  }
}
export async function boundedBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader)
    throw new AppError("INVALID_JSON", "A JSON request body is required.", 400);
  let total = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    total += next.value.byteLength;
    if (total > 10_000) {
      await reader.cancel();
      throw new AppError(
        "BODY_TOO_LARGE",
        "The customer profile is too long.",
        413,
      );
    }
    chunks.push(next.value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new AppError(
      "INVALID_JSON",
      "The request body must be valid JSON.",
      400,
    );
  }
}
