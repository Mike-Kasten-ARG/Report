"use client";

import { Suspense } from "react";
import { FormEvent, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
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
      const res = await Promise.race([
        signIn("credentials", {
          username: username.trim(),
          password: password,
          redirect: false,
        }),
        new Promise<{ ok: false; error: string }>(function (resolve) {
          setTimeout(function () {
            resolve({ ok: false, error: "timeout" });
          }, 20000);
        }),
      ]);
      if (!res || !res.ok) {
        const code = String((res && res.error) || "");
        if (code.indexOf("NO_MEMBERSHIPS") >= 0) {
          setError("This user has no tenant memberships.");
        } else if (code.indexOf("timeout") >= 0) {
          setError("Sign in timed out. Try again.");
        } else {
          setError("Invalid username or password.");
        }
        setPending(false);
        return;
      }
      const sessionRes = await fetch("/api/auth/session");
      const session = await sessionRes.json().catch(function () {
        return null;
      });
      const tenantId = session && session.user && session.user.tenantId;
      const callbackUrl = searchParams.get("callbackUrl") || "/";
      if (!tenantId) {
        router.replace("/login/select-tenant");
      } else {
        router.replace(callbackUrl.indexOf("/login") === 0 ? "/" : callbackUrl);
      }
      router.refresh();
    } catch {
      setError("Sign in failed.");
      setPending(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-m-dark px-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-sm bg-m-card border border-m-border rounded-lg p-6 shadow-lg"
      >
        <h1 className="text-2xl font-bold text-m-accent mb-1">MCubed BI</h1>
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
          className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-m-text mb-4 focus:outline-none focus:border-m-accent"
        />
        <label className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">Password</label>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-m-text mb-6 focus:outline-none focus:border-m-accent"
        />
        <button
          type="submit"
          disabled={pending}
          className="w-full px-3 py-2 rounded bg-m-accent text-white text-sm font-medium hover:opacity-90 disabled:opacity-50"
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
