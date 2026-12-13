import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "../app/api/runs/route";
import { GET } from "../app/api/health/route";
afterEach(() => vi.unstubAllEnvs());
const icp = {
  offering: "Workflow software for firms",
  industry: "Accounting",
  geography: "UK",
  geographyMode: "serves",
  service: "",
  serviceRequired: false,
};
describe("unconfigured HTTP behavior", () => {
  it("rejects invalid input before requiring credentials or MongoDB", async () => {
    const response = await POST(
      new Request("http://localhost/api/runs", { method: "POST", body: "{}" }),
    );
    expect(response.status).toBe(400);
  });
  it("returns a safe setup error without creating fake research", async () => {
    vi.stubEnv("OLOSTEP_API_KEY", "");
    const response = await POST(
      new Request("http://localhost/api/runs", {
        method: "POST",
        body: JSON.stringify({ requestKey: crypto.randomUUID(), icp }),
      }),
    );
    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe("SETUP_REQUIRED");
  });
  it("blocks cross-origin browser submissions", async () => {
    const response = await POST(
      new Request("http://localhost/api/runs", {
        method: "POST",
        headers: { Origin: "https://unrelated.example" },
        body: "{}",
      }),
    );
    expect(response.status).toBe(403);
  });
  it("accepts an external browser origin matching the forwarded public host", async () => {
    const response = await POST(
      new Request("http://internal:3000/api/runs", {
        method: "POST",
        headers: {
          Origin: "https://leads.example.com",
          "X-Forwarded-Host": "leads.example.com",
          "X-Forwarded-Proto": "https",
        },
        body: "{}",
      }),
    );
    expect(response.status).toBe(400);
  });
  it("reports readiness without leaking configuration values", async () => {
    vi.stubEnv("MONGODB_URI", "");
    vi.stubEnv("OLOSTEP_API_KEY", "super-secret");
    const response = await GET();
    const body = await response.json();
    expect(response.status).toBe(503);
    expect(body).toMatchObject({
      ready: false,
      database: false,
      worker: false,
    });
    expect(JSON.stringify(body)).not.toContain("super-secret");
  });
});
