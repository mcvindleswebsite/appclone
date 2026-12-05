"use client";

import { useState } from "react";

/** The shared mcvindle.com login (the same one /me and the inbox use). */
const LOGIN_EMAIL = "vincent@mcvindle.com";

export function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/inbox/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: LOGIN_EMAIL, password }),
      });
      if (response.ok) return onUnlock();
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      setError(data.error ?? "Couldn't log in");
      setPassword("");
    } catch {
      setError("Couldn't reach the server");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="dg dg-lock" data-depth={2}>
      <form className="dg-lock-card" onSubmit={submit}>
        <h1 className="dg-mark dg-mark-big">dig</h1>
        <p className="dg-dust">Music picks from your own library. Log in with your mcvindle.com password.</p>
        <label className="dg-field">
          <span className="dg-field-label">Password</span>
          <input
            className="dg-input"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus
          />
        </label>
        {error && (
          <p className="dg-error-inline" role="alert">
            {error}
          </p>
        )}
        <button className="dg-cta" type="submit" disabled={busy || !password}>
          {busy ? "Checking…" : "Log in"}
        </button>
      </form>
    </main>
  );
}
