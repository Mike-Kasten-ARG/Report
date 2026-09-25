"use client";

import { FormEvent, Suspense, useState } from "react";
import {
  AuthScreen,
  authButtonClass,
  authFieldClass,
  authLabelClass,
} from "../components/AuthScreen";
import { loginAction } from "./actions";

const LOGIN_SUBTITLE = "Use your username and password to open the command center.";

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
        } else if (code === "AUTH_SALESMAN_SCOPE") {
          setError(
            "Salesman scope is unavailable. Sign-in is blocked until public.user_salesman_scope can be read."
          );
        } else if (code === "not_found") {
          setError('No user named "' + username.trim() + '". ' + detail);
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
    <AuthScreen
      title="Sign in"
      subtitle={LOGIN_SUBTITLE}
    >
      <form onSubmit={onSubmit} noValidate>
        {error ? (
          <p id="login-error" className="mb-4 text-sm text-red-300" role="alert">
            {error}
          </p>
        ) : null}
        <label htmlFor="login-username" className={authLabelClass}>
          Username
        </label>
        <input
          id="login-username"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="next"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          disabled={pending}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "login-error" : undefined}
          className={authFieldClass + " mb-4"}
        />
        <label htmlFor="login-password" className={authLabelClass}>
          Password
        </label>
        <input
          id="login-password"
          name="password"
          type="password"
          autoComplete="current-password"
          enterKeyHint="go"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={pending}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "login-error" : undefined}
          className={authFieldClass + " mb-6"}
        />
        <button type="submit" disabled={pending} aria-busy={pending} className={authButtonClass}>
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </AuthScreen>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <AuthScreen title="Sign in" subtitle={LOGIN_SUBTITLE}>
          {null}
        </AuthScreen>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
