import { beforeEach, expect, it, vi } from "vitest";
const generate = vi.hoisted(() => vi.fn());
vi.mock("../lib/db/repository", () => ({ generateOutreachDraft: generate }));
vi.mock("../lib/auth/server", () => ({
  requestUser: vi.fn(async () => ({ _id: "user" })),
  assertRunOwner: vi.fn(async () => {}),
}));
import { POST } from "../app/api/runs/[id]/leads/[leadId]/outreach/route";
import { AppError } from "../lib/config";
const context = {
  params: Promise.resolve({
    id: "51a26991-9e70-4154-b4c9-f14ce6a0862b",
    leadId: "1bb70a04-eabe-4bc4-bdb5-2371279dddc9",
  }),
};
beforeEach(() => {
  generate.mockReset();
});
it("creates then returns a cached draft without client-supplied company facts", async () => {
  generate
    .mockResolvedValueOnce({ created: true, draft: { status: "ready" } })
    .mockResolvedValueOnce({ created: false, draft: { status: "ready" } });
  expect(
    (
      await POST(
        new Request("http://localhost/api/outreach", { method: "POST" }),
        context,
      )
    ).status,
  ).toBe(201);
  expect(
    (
      await POST(
        new Request("http://localhost/api/outreach", { method: "POST" }),
        context,
      )
    ).status,
  ).toBe(200);
  expect(generate.mock.calls[0]).toEqual([
    "51a26991-9e70-4154-b4c9-f14ce6a0862b",
    "1bb70a04-eabe-4bc4-bdb5-2371279dddc9",
  ]);
});
it("rejects foreign origins before database access", async () => {
  expect(
    (
      await POST(
        new Request("http://localhost/api/outreach", {
          method: "POST",
          headers: { origin: "https://other.com" },
        }),
        context,
      )
    ).status,
  ).toBe(403);
  expect(generate).not.toHaveBeenCalled();
});
it("rejects invalid IDs and active research", async () => {
  expect(
    (
      await POST(
        new Request("http://localhost/api/outreach", { method: "POST" }),
        { params: Promise.resolve({ id: "bad", leadId: "bad" }) },
      )
    ).status,
  ).toBe(404);
  generate.mockImplementation(async () => {
    throw new AppError("RESEARCH_ACTIVE", "Wait for research", 409);
  });
  expect(
    (
      await POST(
        new Request("http://localhost/api/outreach", { method: "POST" }),
        context,
      )
    ).status,
  ).toBe(409);
});
