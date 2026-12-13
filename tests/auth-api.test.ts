import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  revokeSession: vi.fn(),
}));
vi.mock("../lib/auth/service", () => mocks);
import { POST } from "../app/api/auth/[action]/route";
import { AppError } from "../lib/config";
const request = (body: unknown, origin = "http://localhost") =>
  new Request("http://localhost/api/auth/signup", {
    method: "POST",
    headers: {
      origin,
      "content-type": "application/json",
      cookie: "lf_session=old",
    },
    body: JSON.stringify(body),
  });
const context = (action: string) => ({ params: Promise.resolve({ action }) });
beforeEach(() => {
  vi.clearAllMocks();
});
it("creates a private session cookie and returns only public user information", async () => {
  mocks.authenticate.mockResolvedValue({
    user: { _id: "user", name: "Test", email: "test@example.com" },
    token: "secret-token",
    expiresAt: new Date(Date.now() + 86400000),
  });
  const response = await POST(
    request({
      name: "Test",
      email: " TEST@example.com ",
      password: "long-password-123",
    }),
    context("signup"),
  );
  expect(response.status).toBe(201);
  expect(response.headers.get("set-cookie")).toContain("HttpOnly");
  expect(response.headers.get("set-cookie")).toContain("SameSite=lax");
  expect(response.headers.get("cache-control")).toBe("no-store");
  const body = await response.json();
  expect(body.redirect).toBe("/dashboard");
  expect(JSON.stringify(body)).not.toContain("secret-token");
  expect(mocks.authenticate).toHaveBeenCalledWith("signup", {
    name: "Test",
    email: "test@example.com",
    password: "long-password-123",
  });
  expect(mocks.revokeSession).toHaveBeenCalledWith("old");
});
it("rejects invalid forms and foreign origins before authentication", async () => {
  expect((await POST(request({}), context("signup"))).status).toBe(400);
  expect(
    (await POST(request({}, "https://foreign.example"), context("login")))
      .status,
  ).toBe(403);
  expect(mocks.authenticate).not.toHaveBeenCalled();
});
it("accepts the configured public origin behind a forwarded host proxy", async () => {
  mocks.authenticate.mockResolvedValue({
    user: { _id: "user", name: "Test", email: "test@example.com" },
    token: "secret-token",
    expiresAt: new Date(Date.now() + 86400000),
  });
  const proxied = new Request("http://internal:3000/api/auth/signup", {
    method: "POST",
    headers: {
      origin: "https://leads.example.com",
      "x-forwarded-host": "leads.example.com",
      "x-forwarded-proto": "https",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      name: "Test",
      email: "test@example.com",
      password: "long-password-123",
    }),
  });
  expect((await POST(proxied, context("signup"))).status).toBe(201);
});
it("surfaces credential errors and clears logout cookies", async () => {
  mocks.authenticate.mockRejectedValue(
    new AppError("INVALID_CREDENTIALS", "Email or password is incorrect.", 401),
  );
  expect(
    (
      await POST(
        request({ email: "test@example.com", password: "wrong" }),
        context("login"),
      )
    ).status,
  ).toBe(401);
  const response = await POST(request({}), context("logout"));
  expect(response.status).toBe(200);
  expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
});
