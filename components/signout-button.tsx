"use client";
import { useState } from "react";
export function SignoutButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  return (
    <span>
      <button
        className="nav-logout"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(false);
          try {
            const result = await fetch("/api/auth/logout", { method: "POST" });
            if (!result.ok) throw new Error();
            window.location.assign("/login");
          } catch {
            setError(true);
            setBusy(false);
          }
        }}
      >
        {busy ? "Signing out…" : "Log out"}
      </button>
      {error && <small role="alert">Couldn’t log out. Try again.</small>}
    </span>
  );
}
