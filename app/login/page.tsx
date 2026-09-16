"use client";

import { Suspense } from "react";
import { FormEvent, useState } from "react";
import { loginAction } from "./actions";

function LoginForm() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!username.trim() || !password) {
      setError("Username and password are required.");
      return;
    }
    setPending(true);
    try {
      const result = await loginAction(username.trim(), password);
      if (!result || !result.ok) {
        const code = String((result && result.error) || "");
        const detail = String((result && result.detail) || "");
        if (code === "NO_MEMBERSHIPS") {
          setError("This user has no tenant memberships.");
        } else if (code === "AUTH_DB") {
          setError("Database role cannot read public.users. " + detail);
        } else if (code === "AUTH_MAP") {
          setError("Found a users row but required columns are missing. Check public.users in Neon.");
        } else if (code === "AUTH_CRYPT") {
          setError("App database role cannot call crypt(). In Neon as owner run: GRANT EXECUTE ON FUNCTION crypt(text, text) TO PUBLIC;");
        } else if (code === "not_found") {
          setError("No user named \"" + username.trim() + "\". " + detail);
        } else if (code === "inactive") {
          setError("That user is inactive.");
        } else if (code === "bad_password") {
          setError("Password does not match the hash in public.users. Re-run the Neon crypt() UPDATE as owner.");
        } else if (code === "required") {
          setError("Username and password are required.");
        } else if (code === "invalid") {
          setError("Invalid username or password.");
        } else {
          setError("Sign in failed." + (detail ? " " + detail : ""));
        }
        setPending(false);
      }
    } catch {
      setError("Sign in failed.");
      setPending(false);
    }
  }

  return (
    <div
      className="min-h-dvh flex items-center justify-center bg-m-dark px-4 py-8"
      style={{
        paddingTop: "max(2rem, env(safe-area-inset-top, 0px))",
        paddingBottom: "max(2rem, env(safe-area-inset-bottom, 0px))",
      }}
    >
      <form
        onSubmit={onSubmit}
        className="w-full max-w-sm bg-m-card border border-m-border rounded-lg p-6 shadow-lg"
      >
        <div className="flex items-center gap-3 mb-1">
          <img
            src="/mcubed-bi-logo.png"
            alt=""
            width={36}
            height={36}
            className="h-9 w-9 shrink-0 object-contain"
          />
          <h1 className="text-2xl font-bold tracking-tight text-white">MCubed BI</h1>
        </div>
        <p className="text-sm text-m-text-muted mb-6">Sign in with your username</p>
        {error ? (
          <p className="mb-4 text-sm text-red-300" role="alert">
            {error}
          </p>
        ) : null}
        <label className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">Username</label>
        <input
          name="username"
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          className="w-full min-h-11 bg-m-dark border border-m-border rounded px-3 py-2 text-base text-m-text mb-4 focus:outline-none focus:border-m-accent"
        />
        <label className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">Password</label>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full min-h-11 bg-m-dark border border-m-border rounded px-3 py-2 text-base text-m-text mb-6 focus:outline-none focus:border-m-accent"
        />
        <button
          type="submit"
          disabled={pending}
          className="w-full min-h-11 px-3 py-2 rounded bg-m-accent text-m-on-accent text-sm font-medium hover:opacity-90 disabled:opacity-50"
        >
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
