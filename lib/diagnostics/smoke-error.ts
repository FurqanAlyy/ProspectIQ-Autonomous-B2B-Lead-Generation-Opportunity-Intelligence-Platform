import { AppError, safeError } from "../config";

// Never serialize driver messages, stacks, connection strings, or error payloads.
export function smokeError(error: unknown) {
  if (error instanceof AppError) return safeError(error);
  const value = error as { name?: unknown; code?: unknown } | null;
  const codes: Record<number, [string, string]> = {
    20: [
      "MONGODB_TRANSACTIONS_REQUIRED",
      "Run admission requires MongoDB Atlas or a replica set; a standalone MongoDB server does not support transactions.",
    ],
    13: [
      "MONGODB_UNAUTHORIZED",
      "MongoDB connected but denied this operation. Check database user permissions.",
    ],
    18: [
      "MONGODB_AUTH_FAILED",
      "MongoDB authentication failed. Check the database credentials.",
    ],
    85: [
      "MONGODB_INDEX_OPTIONS_CONFLICT",
      "An existing index has different options. Inspect indexes before changing them.",
    ],
    86: [
      "MONGODB_INDEX_KEY_CONFLICT",
      "An existing index has a conflicting definition. Inspect indexes before changing them.",
    ],
    11000: [
      "MONGODB_DUPLICATE_KEY",
      "A MongoDB unique index rejected duplicate data. Inspect the collection indexes and run records.",
    ],
  };
  if (typeof value?.code === "number" && codes[value.code]) {
    const [code, message] = codes[value.code];
    return { code, message };
  }
  const names = [
    "MongoServerSelectionError",
    "MongoNetworkError",
    "MongoNetworkTimeoutError",
    "MongoParseError",
    "MongoServerError",
  ];
  return {
    ...safeError(error),
    ...(typeof value?.name === "string" && names.includes(value.name)
      ? { errorType: value.name }
      : {}),
  };
}
