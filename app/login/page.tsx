"use client";

import { FormEvent, Suspense, useState } from "react";
import { AuthScreen, authFieldClass, authLabelClass } from "../components/AuthScreen";
import { isAuthRedirectError, loginFormError, LOGIN_FAILED_MESSAGE } from "../lib/auth/loginFailure";
import { loginAction } from "./actions";

const LOGIN_SUBTITLE = "Use your username and password to open the command center.";

/** Login-gate Sign in. Uses --m-btn-primary-* (#1565c0 / white) so text-on-fill is AA. */
const LOGIN_SIGN_IN_BUTTON_CLASS =
  "w-full min-h-11 rounded-xl bg-m-btn-primary px-3 text-sm font-semibold text-m-btn-primary-fg transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-m-btn-primary/70 focus-visible:ring-offset-2 focus-visible:ring-offset-m-card";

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
      const message = loginFormError(result);
      if (message) {
        setError(message);
        setPending(false);
      }
    } catch (err) {
      if (isAuthRedirectError(err)) throw err;
      setError(LOGIN_FAILED_MESSAGE);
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
        <button type="submit" disabled={pending} className={LOGIN_SIGN_IN_BUTTON_CLASS} aria-busy={pending}>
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
