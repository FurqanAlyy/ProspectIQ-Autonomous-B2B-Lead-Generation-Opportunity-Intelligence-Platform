"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { loginSchema, signupSchema } from "@/lib/auth/contracts";
export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const guard = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string[]>>({});
  const [show, setShow] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (guard.current) return;
    setError("");
    setFields({});
    const data = new FormData(event.currentTarget);
    const input = {
      email: String(data.get("email") ?? ""),
      password: String(data.get("password") ?? ""),
      ...(mode === "signup" ? { name: String(data.get("name") ?? "") } : {}),
    };
    const parsed = (mode === "signup" ? signupSchema : loginSchema).safeParse(
      input,
    );
    if (!parsed.success) {
      setFields(parsed.error.flatten().fieldErrors);
      return;
    }
    guard.current = true;
    setBusy(true);
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const result = await response.json();
      if (!response.ok) {
        setFields(result.fields ?? {});
        throw new Error(
          result.error || "We couldn’t complete this request. Try again.",
        );
      }
      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to connect. Please try again.",
      );
    } finally {
      guard.current = false;
      setBusy(false);
    }
  }
  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      <fieldset disabled={busy}>
        {mode === "signup" && (
          <div className="auth-field">
            <label htmlFor="name">Full name</label>
            <input
              id="name"
              name="name"
              autoComplete="name"
              placeholder="Alex Morgan"
              maxLength={80}
              required
              aria-invalid={!!fields.name}
              aria-describedby="name-error"
            />
            <p id="name-error" className="field-error">
              {fields.name?.[0]}
            </p>
          </div>
        )}
        <div className="auth-field">
          <label htmlFor="email">Email address</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="alex@company.com"
            maxLength={254}
            required
            aria-invalid={!!fields.email}
            aria-describedby="email-error"
          />
          <p id="email-error" className="field-error">
            {fields.email?.[0]}
          </p>
        </div>
        <div className="auth-field">
          <label htmlFor="password">Password</label>
          <div className="password-field">
            <input
              id="password"
              name="password"
              type={show ? "text" : "password"}
              autoComplete={
                mode === "signup" ? "new-password" : "current-password"
              }
              placeholder={
                mode === "signup"
                  ? "Create a strong password"
                  : "Enter your password"
              }
              maxLength={128}
              required
              aria-invalid={!!fields.password}
              aria-describedby="password-hint password-error"
            />
            <button
              type="button"
              onClick={() => setShow(!show)}
              aria-label={show ? "Hide password" : "Show password"}
            >
              {show ? "Hide" : "Show"}
            </button>
          </div>
          {mode === "signup" && (
            <p id="password-hint" className="auth-hint">
              At least 12 characters. A few memorable words work well.
            </p>
          )}
          <p id="password-error" className="field-error">
            {fields.password?.[0]}
          </p>
        </div>
        <button
          className="primary-button auth-submit"
          disabled={busy}
          type="submit"
        >
          {busy
            ? "Please wait…"
            : mode === "signup"
              ? "Create your workspace"
              : "Log in to your workspace"}
          <span aria-hidden="true">↗</span>
        </button>
      </fieldset>
      {error && (
        <div className="alert error" role="alert">
          {error}
        </div>
      )}
      <p className="auth-switch">
        {mode === "signup"
          ? "Already have an account? "
          : "New to ProspectIQ? "}
        <Link href={mode === "signup" ? "/login" : "/signup"}>
          {mode === "signup" ? "Log in" : "Create an account"}
        </Link>
      </p>
    </form>
  );
}
