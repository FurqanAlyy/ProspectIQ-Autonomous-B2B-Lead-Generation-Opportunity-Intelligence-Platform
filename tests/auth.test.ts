import { expect, it } from "vitest";
import { hashPassword, verifyPassword, findSession } from "../lib/auth/service";
import { signupSchema } from "../lib/auth/contracts";
it("hashes passwords with random salts and validates credentials", async () => {
  const a = await hashPassword("a-long-password");
  const b = await hashPassword("a-long-password");
  expect(a).not.toBe(b);
  expect(a).not.toContain("a-long-password");
  expect(await verifyPassword("a-long-password", a)).toBe(true);
  expect(await verifyPassword("wrong", a)).toBe(false);
  expect(await verifyPassword("anything", "bad-hash")).toBe(false);
});
it("normalizes registration and rejects weak or unexpected fields", () => {
  expect(
    signupSchema.parse({
      name: " Test User ",
      email: " TEST@EXAMPLE.COM ",
      password: "long-password-123",
    }).email,
  ).toBe("test@example.com");
  expect(
    signupSchema.safeParse({ name: "T", email: "bad", password: "short" })
      .success,
  ).toBe(false);
  expect(
    signupSchema.safeParse({
      name: "Test",
      email: "test@example.com",
      password: "long-password-123",
      admin: true,
    }).success,
  ).toBe(false);
});
it("rejects absent and malformed sessions without database access", async () => {
  expect(await findSession(undefined)).toBeNull();
  expect(await findSession("forged")).toBeNull();
});
