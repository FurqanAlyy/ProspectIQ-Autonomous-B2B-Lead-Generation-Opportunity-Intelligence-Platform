const required = [
  "MONGODB_URI",
  "OLOSTEP_API_KEY",
  "GEMINI_API_KEY",
  "GEMINI_MODEL",
] as const;
export function missingConfiguration(): string[] {
  return required.filter((key) => !process.env[key]?.trim());
}
export function env(key: string): string {
  const value = process.env[key]?.trim();
  if (!value)
    throw new AppError(
      "CONFIGURATION_MISSING",
      `Missing server setting: ${key}`,
      503,
    );
  return value;
}
export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 500,
  ) {
    super(message);
  }
}
export function safeError(error: unknown): { code: string; message: string } {
  if (error instanceof AppError)
    return { code: error.code, message: error.message };
  return {
    code: "INTERNAL_ERROR",
    message:
      "The operation could not be completed. Check the server configuration and try again.",
  };
}
