import {
  randomBytes,
  randomUUID,
  scrypt as nodeScrypt,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { MongoServerError } from "mongodb";
import { database } from "../db/mongodb";
import { AppError } from "../config";
import type { User, PublicUser } from "./contracts";
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const derive = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) =>
    nodeScrypt(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  );
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `scrypt:${salt}:${(await derive(password, salt)).toString("hex")}`;
}
export async function verifyPassword(password: string, encoded: string) {
  const [scheme, salt, key] = encoded.split(":");
  if (
    scheme !== "scrypt" ||
    !/^[a-f0-9]{32}$/.test(salt ?? "") ||
    !/^[a-f0-9]{128}$/.test(key ?? "")
  )
    return false;
  return timingSafeEqual(await derive(password, salt), Buffer.from(key, "hex"));
}
export async function authCollections() {
  const db = await database();
  return {
    users: db.collection<User>("users"),
    sessions: db.collection<{ _id: string; userId: string; expiresAt: Date }>(
      "sessions",
    ),
    limits: db.collection<{ _id: string; count: number; expiresAt: Date }>(
      "auth_limits",
    ),
  };
}
let indexes: Promise<unknown> | undefined;
export async function initializeAuth() {
  indexes ??= (async () => {
    const c = await authCollections();
    await Promise.all([
      c.users.createIndex({ email: 1 }, { unique: true }),
      c.sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      c.limits.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    ]);
  })().catch((error) => {
    indexes = undefined;
    throw error;
  });
  await indexes;
}
async function throttle(key: string, max: number, windowMs: number) {
  const c = await authCollections();
  const bucket = Math.floor(Date.now() / windowMs);
  const _id = hash(`${key}:${bucket}`);
  try {
    await c.limits.updateOne(
      { _id },
      {
        $setOnInsert: {
          count: 0,
          expiresAt: new Date((bucket + 1) * windowMs),
        },
      },
      { upsert: true },
    );
  } catch (error) {
    if (!(error instanceof MongoServerError && error.code === 11000))
      throw error;
  }
  const result = await c.limits.findOneAndUpdate(
    { _id, count: { $lt: max } },
    { $inc: { count: 1 } },
    { returnDocument: "after" },
  );
  if (!result)
    throw new AppError(
      "AUTH_RATE_LIMIT",
      "Too many attempts. Please wait a few minutes and try again.",
      429,
    );
}
const publicUser = (user: User): PublicUser => ({
  _id: user._id,
  name: user.name,
  email: user.email,
});
export async function authenticate(
  action: "login" | "signup",
  input: { email: string; password: string; name?: string },
) {
  await initializeAuth();
  await throttle(`global:${action}`, action === "signup" ? 20 : 100, 60_000);
  await throttle(`account:${input.email}`, 10, 15 * 60_000);
  const c = await authCollections();
  let user: User | null;
  if (action === "signup") {
    user = {
      _id: randomUUID(),
      name: input.name!,
      email: input.email,
      passwordHash: await hashPassword(input.password),
      createdAt: new Date().toISOString(),
    };
    try {
      await c.users.insertOne(user);
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 11000)
        throw new AppError(
          "REGISTRATION_FAILED",
          "Could not create this account. If you already registered, log in instead.",
          409,
        );
      throw error;
    }
  } else {
    user = await c.users.findOne({ email: input.email });
    const dummy = `scrypt:${"0".repeat(32)}:${"0".repeat(128)}`;
    const valid = await verifyPassword(
      input.password,
      user?.passwordHash ?? dummy,
    );
    if (!user || !valid)
      throw new AppError(
        "INVALID_CREDENTIALS",
        "Email or password is incorrect.",
        401,
      );
  }
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 7 * 86400_000);
  await c.sessions.insertOne({ _id: hash(token), userId: user._id, expiresAt });
  return { user: publicUser(user), token, expiresAt };
}
export async function findSession(token: string | undefined) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const c = await authCollections();
  const session = await c.sessions.findOne({
    _id: hash(token),
    expiresAt: { $gt: new Date() },
  });
  if (!session) return null;
  const user = await c.users.findOne({ _id: session.userId });
  return user ? publicUser(user) : null;
}
export async function revokeSession(token: string | undefined) {
  if (token && /^[a-f0-9]{64}$/.test(token))
    await (await authCollections()).sessions.deleteOne({ _id: hash(token) });
}
