"use client";

import { useEffect, useState } from "react";
import AskMikeAdminErrorState from "./admin/AskMikeAdminErrorState";
import AskMikeAdminLoading from "./admin/AskMikeAdminLoading";
import { profileEmailPatch403Message } from "../lib/auth/profileEmailErrors";
import { PROFILE_EMAIL_API } from "../lib/auth/profileHref";
import {
  SELF_EMAIL_PASSWORD_REQUIRED,
  USER_EMAIL_MAX,
  adminUserEmailFieldError,
} from "../lib/auth/userEmail";

const SAVE_NOTICE = "Email saved.";
const CLEAR_NOTICE = "Email cleared.";
const LOAD_ERROR = "Failed to load email";
const SAVE_ERROR = "Couldn't save email.";
const CURRENT_NONE = "No email on file";
const HELPER = "Stored lowercase. Leave blank to clear.";
const PASSWORD_HELPER = "Required to save or clear your email.";

export default function ProfileEmailForm() {
  const [maskedEmail, setMaskedEmail] = useState<string | null>(null);
  const [hasEmail, setHasEmail] = useState(false);
  const [draft, setDraft] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(function () {
    let cancelled = false;
    fetch(PROFILE_EMAIL_API)
      .then(function (res) {
        return res.json().then(function (data) {
          return { ok: res.ok, data: data };
        });
      })
      .then(function (out) {
        if (cancelled) return;
        if (!out.ok) {
          setLoadError(String((out.data && out.data.error) || LOAD_ERROR));
          return;
        }
        const masked = out.data.maskedEmail ? String(out.data.maskedEmail) : null;
        setHasEmail(!!out.data.hasEmail);
        setMaskedEmail(masked);
      })
      .catch(function () {
        if (!cancelled) setLoadError(LOAD_ERROR);
      })
      .finally(function () {
        if (!cancelled) setLoading(false);
      });
    return function () {
      cancelled = true;
    };
  }, []);

  async function submit(nextEmail: string, cleared: boolean) {
    if (pending) return;
    if (!password) {
      setError(SELF_EMAIL_PASSWORD_REQUIRED);
      setFieldError("");
      setNotice("");
      return;
    }
    setPending(true);
    setError("");
    setFieldError("");
    setNotice("");
    try {
      const res = await fetch(PROFILE_EMAIL_API, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: nextEmail, password: password }),
      });
      let data: { error?: string; hasEmail?: boolean; maskedEmail?: string | null } = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }
      if (res.status === 403) {
        setError(profileEmailPatch403Message(data.error));
        return;
      }
      if (!res.ok) {
        const field = adminUserEmailFieldError(data.error);
        if (field) {
          setFieldError(field);
          return;
        }
        setError(String(data.error || SAVE_ERROR));
        return;
      }
      const masked = data.maskedEmail ? String(data.maskedEmail) : null;
      setHasEmail(!!data.hasEmail);
      setMaskedEmail(masked);
      setDraft("");
      setPassword("");
      setNotice(cleared || !data.hasEmail ? CLEAR_NOTICE : SAVE_NOTICE);
    } catch {
      setError(SAVE_ERROR);
    } finally {
      setPending(false);
    }
  }

  if (loading) return <AskMikeAdminLoading label="Loading profile" />;
  if (loadError) return <AskMikeAdminErrorState error={loadError} />;

  return (
    <form
      method="post"
      onSubmit={function (e) {
        e.preventDefault();
        void submit(draft, false);
      }}
      className="space-y-5"
    >
      {error ? (
        <div className="mb-4">
          <AskMikeAdminErrorState error={error} />
        </div>
      ) : null}
      {notice ? (
        <p className="mb-4 text-sm text-alert-ok" role="status" data-testid="profile-email-notice">
          {notice}
        </p>
      ) : null}

      <section className="card-shell">
        <div className="p-4 sm:p-5">
          <p className="card-shell-kicker">Identity</p>
          <div className="card-shell-title">Email</div>
          <p className="mt-2 text-sm text-m-text-muted" data-testid="profile-email-current">
            {hasEmail && maskedEmail ? "Current: " + maskedEmail : CURRENT_NONE}
          </p>
          <div className="mt-3">
            <label htmlFor="profile-user-email" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              Email
            </label>
            <input
              id="profile-user-email"
              type="email"
              value={draft}
              maxLength={USER_EMAIL_MAX}
              autoComplete="email"
              placeholder="Optional"
              disabled={pending}
              onChange={function (e) {
                setDraft(e.target.value);
                setFieldError("");
                setNotice("");
              }}
              aria-invalid={fieldError ? true : undefined}
              aria-describedby={fieldError ? "profile-user-email-error" : "profile-user-email-help"}
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-m-text focus:outline-none focus:border-m-accent disabled:opacity-50"
            />
            {fieldError ? (
              <p id="profile-user-email-error" className="mt-1 text-xs text-alert-critical" role="alert">
                {fieldError}
              </p>
            ) : (
              <p id="profile-user-email-help" className="mt-1 text-xs text-m-text-muted">
                {HELPER}
              </p>
            )}
          </div>
          <div className="mt-3">
            <label htmlFor="profile-user-password" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              Current password
            </label>
            <input
              id="profile-user-password"
              type="password"
              value={password}
              autoComplete="current-password"
              disabled={pending}
              onChange={function (e) {
                setPassword(e.target.value);
                setError("");
                setNotice("");
              }}
              aria-describedby="profile-user-password-help"
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-m-text focus:outline-none focus:border-m-accent disabled:opacity-50"
            />
            <p id="profile-user-password-help" className="mt-1 text-xs text-m-text-muted">
              {PASSWORD_HELPER}
            </p>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending}
          className="px-3 py-2 rounded bg-m-accent text-m-on-accent text-sm font-medium hover:opacity-90 disabled:opacity-50"
        >
          Save
        </button>
        <button
          type="button"
          disabled={pending || (!hasEmail && !draft)}
          onClick={function () {
            void submit("", true);
          }}
          className="px-3 py-2 rounded border border-m-border text-sm text-m-text hover:border-m-accent disabled:opacity-50"
        >
          Clear
        </button>
      </div>
    </form>
  );
}
