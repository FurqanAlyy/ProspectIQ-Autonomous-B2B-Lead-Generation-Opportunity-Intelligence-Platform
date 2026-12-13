import { setTimeout } from "node:timers/promises";
import { safeError } from "../config";
export const retryableExtraction = (error: unknown) =>
  ["PROVIDER_HTTP_503", "PROVIDER_TIMEOUT"].includes(safeError(error).code);
export async function retryDelay(signal: AbortSignal) {
  await setTimeout(1000 + Math.floor(Math.random() * 1000), undefined, {
    signal,
  });
}
