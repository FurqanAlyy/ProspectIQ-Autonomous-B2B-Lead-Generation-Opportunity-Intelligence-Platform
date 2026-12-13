"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { icpSchema, type IcpInput } from "@/lib/contracts";
const preset: IcpInput = {
  offering: "We provide workflow automation software for accounting practices.",
  industry: "Accounting firms",
  geography: "United Kingdom",
  geographyMode: "serves",
  service: "Payroll services",
  serviceRequired: false,
};
export function IcpForm() {
  const router = useRouter();
  const [form, setForm] = useState<IcpInput>({
    offering: "",
    industry: "",
    geography: "",
    geographyMode: "serves",
    service: "",
    serviceRequired: false,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [readiness, setReadiness] = useState<
    "checking" | "ready" | "unavailable"
  >("checking");
  const [fields, setFields] = useState<Record<string, string>>({});
  const request = useRef<{ payload: string; key: string } | null>(null);
  const submitting = useRef(false);
  useEffect(() => {
    let alive = true;
    fetch("/api/health")
      .then((r) => r.json())
      .then((data) => {
        if (alive) setReadiness(data.ready ? "ready" : "unavailable");
      })
      .catch(() => {
        if (alive) setReadiness("unavailable");
      });
    return () => {
      alive = false;
    };
  }, []);
  function update<K extends keyof IcpInput>(field: K, value: IcpInput[K]) {
    setForm((previous) => ({ ...previous, [field]: value }));
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    setError("");
    setFields({});
    const parsed = icpSchema.safeParse({
      ...form,
      preferences: (form.preferences ?? []).filter((v) => v.trim()),
      exclusions: (form.exclusions ?? []).filter((v) => v.trim()),
    });
    if (!parsed.success) {
      setFields(
        Object.fromEntries(
          parsed.error.issues.map((issue) => [
            String(issue.path[0]),
            issue.message,
          ]),
        ),
      );
      return;
    }
    submitting.current = true;
    setBusy(true);
    const payload = JSON.stringify(parsed.data);
    if (request.current?.payload !== payload)
      request.current = { payload, key: crypto.randomUUID() };
    try {
      const response = await fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestKey: request.current!.key,
          icp: parsed.data,
        }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.error || "Could not start research. Please try again.",
        );
      router.push(`/runs/${result.id}`);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not connect. Please try again.",
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="form-card">
      <div className="card-heading">
        <div>
          <span className="eyebrow">01 / DEFINE YOUR AUDIENCE</span>
          <h2>Who is your ideal customer?</h2>
        </div>
        <button
          type="button"
          className="text-button"
          disabled={busy}
          onClick={() => {
            setForm(preset);
            setFields({});
            setError("");
          }}
        >
          Use example <span aria-hidden="true">↗</span>
        </button>
      </div>
      <form onSubmit={submit} noValidate>
        <fieldset disabled={busy}>
          <label htmlFor="offering">
            What do you sell? <span className="required">*</span>
          </label>
          <textarea
            id="offering"
            placeholder="e.g. Workflow automation software for accounting practices"
            rows={3}
            maxLength={800}
            value={form.offering}
            onChange={(e) => update("offering", e.target.value)}
            aria-invalid={!!fields.offering}
            aria-describedby={fields.offering ? "offering-error" : undefined}
          />
          {fields.offering && (
            <p id="offering-error" className="field-error">
              {fields.offering}
            </p>
          )}
          <div className="field-row">
            <div>
              <label htmlFor="industry">
                Target business type <span className="required">*</span>
              </label>
              <input
                id="industry"
                placeholder="e.g. Accounting firms"
                maxLength={160}
                value={form.industry}
                onChange={(e) => update("industry", e.target.value)}
                aria-invalid={!!fields.industry}
                aria-describedby={
                  fields.industry ? "industry-error" : undefined
                }
              />
              {fields.industry && (
                <p id="industry-error" className="field-error">
                  {fields.industry}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="geography">
                Target location <span className="required">*</span>
              </label>
              <input
                id="geography"
                placeholder="e.g. United Kingdom"
                maxLength={160}
                value={form.geography}
                onChange={(e) => update("geography", e.target.value)}
                aria-invalid={!!fields.geography}
                aria-describedby={
                  fields.geography ? "geography-error" : undefined
                }
              />
              {fields.geography && (
                <p id="geography-error" className="field-error">
                  {fields.geography}
                </p>
              )}
            </div>
          </div>
          <label htmlFor="location-mode">How should location match?</label>
          <select
            id="location-mode"
            value={form.geographyMode}
            onChange={(e) =>
              update(
                "geographyMode",
                e.target.value as IcpInput["geographyMode"],
              )
            }
          >
            <option value="serves">Serves customers in this location</option>
            <option value="headquarters">Headquartered in this location</option>
          </select>
          <p className="field-hint">
            Must-haves need verified evidence. Unchecked criteria affect ranking
            as preferences.
          </p>
          {(["industryRequired", "geographyRequired"] as const).map((field) => (
            <label className="checkbox-label" key={field}>
              <input
                type="checkbox"
                checked={form[field] ?? true}
                onChange={(e) => update(field, e.target.checked)}
              />
              {field === "industryRequired" ? "Business type" : "Location"} is a
              must-have
            </label>
          ))}
          <label htmlFor="result-limit">Companies to research</label>
          <select
            id="result-limit"
            value={form.resultLimit ?? 5}
            onChange={(e) => update("resultLimit", Number(e.target.value))}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                Up to {n}
              </option>
            ))}
          </select>
          {(["preferences", "exclusions"] as const).map((field) => (
            <div key={field}>
              <label htmlFor={field}>
                {field === "preferences"
                  ? "Additional preferences (up to 3)"
                  : "Exclude companies meeting these conditions (up to 2)"}
              </label>
              <textarea
                id={field}
                rows={2}
                value={(form[field] ?? []).join("\n")}
                onChange={(e) => update(field, e.target.value.split("\n"))}
                aria-invalid={!!fields[field]}
                placeholder={
                  field === "preferences"
                    ? "Offers cloud accounting services"
                    : "Operates as a recruitment agency"
                }
              />
              <p className="field-hint">
                One condition per line.{" "}
                {field === "exclusions"
                  ? "An unverified exclusion requires review; absence is not proof."
                  : "Preferences improve ranking but are not mandatory."}
              </p>
              {fields[field] && <p className="field-error">{fields[field]}</p>}
            </div>
          ))}
          <label htmlFor="service">
            A service they should offer{" "}
            <span className="optional">Optional</span>
          </label>
          <input
            id="service"
            placeholder="e.g. Payroll services"
            maxLength={160}
            value={form.service}
            onChange={(e) => update("service", e.target.value)}
          />
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={form.serviceRequired}
              disabled={!form.service || busy}
              onChange={(e) => update("serviceRequired", e.target.checked)}
            />{" "}
            Make this service a must-have
          </label>
          <div className="form-bottom">
            <div className="scope-caption">
              <span aria-hidden="true">◎</span>
              <span>
                Up to {form.resultLimit ?? 5} companies · Live web research
              </span>
            </div>
            <button className="primary-button" type="submit" disabled={busy}>
              {busy ? "Starting research…" : "Find matching companies"}{" "}
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </fieldset>
        {error && (
          <div role="alert" className="alert error">
            {error}
          </div>
        )}
        <div className={`readiness ${readiness}`} role="status">
          <span className="dot" />
          {readiness === "ready"
            ? "Research services are ready"
            : readiness === "checking"
              ? "Checking research services…"
              : "Live research needs server configuration or a running worker."}
        </div>
      </form>
    </section>
  );
}
