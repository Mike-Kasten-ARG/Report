"use client";

import { useEffect, useState } from "react";
import AskMikeAdminErrorState from "./admin/AskMikeAdminErrorState";
import AskMikeAdminLoading from "./admin/AskMikeAdminLoading";
import { profileEmailPatchSaveMessage } from "../lib/auth/profileEmailErrors";
import { PROFILE_EMAIL_API } from "../lib/auth/profileHref";
import {
  SELF_EMAIL_CONFIRM_SENT,
  SELF_EMAIL_PASSWORD_REQUIRED,
  USER_EMAIL_MAX,
  adminUserEmailFieldError,
} from "../lib/auth/userEmail";

const SAVE_NOTICE = "Email saved.";
const CLEAR_NOTICE = "Email cleared.";
const LOAD_ERROR = "Failed to load email";
const SAVE_ERROR = "Couldn't save email.";
const CURRENT_NONE = "No email on file";
const HELPER = "Stored lowercase. A new address is saved only after you confirm it. Leave blank to clear.";
const PASSWORD_HELPER = "Required to save or clear your email.";

export type ProfileEmailFormViewProps = {
  maskedEmail: string | null;
  hasEmail: boolean;
  pendingMaskedEmail?: string | null;
  draft: string;
  password: string;
  pending: boolean;
  error: string;
  fieldError: string;
  notice: string;
  onDraftChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSave: () => void;
  onClear: () => void;
};

export function ProfileEmailFormView(props: ProfileEmailFormViewProps) {
  const pendingMasked = props.pendingMaskedEmail ? String(props.pendingMaskedEmail).trim() : "";
  return (
    <form
      method="post"
      onSubmit={function (e) {
        e.preventDefault();
        props.onSave();
      }}
      className="space-y-5"
    >
      {props.error ? (
        <p className="mb-4 text-sm text-alert-critical" role="alert" data-testid="profile-email-save-error">
          {props.error}
        </p>
      ) : null}
      {props.notice ? (
        <p className="mb-4 text-sm text-alert-ok" role="status" data-testid="profile-email-notice">
          {props.notice}
        </p>
      ) : null}

      <section className="card-shell">
        <div className="p-4 sm:p-5">
          <p className="card-shell-kicker">Identity</p>
          <div className="card-shell-title">Email</div>
          <p className="mt-2 text-sm text-m-text-muted" data-testid="profile-email-current">
            {props.hasEmail && props.maskedEmail ? "Current: " + props.maskedEmail : CURRENT_NONE}
          </p>
          {pendingMasked ? (
            <p className="mt-1 text-sm text-m-text-muted" data-testid="profile-email-pending">
              Confirmation pending for {pendingMasked}.
            </p>
          ) : null}
          <div className="mt-3">
            <label htmlFor="profile-user-email" className="block text-xs uppercase tracking-wide text-m-text-muted mb-1">
              Email
            </label>
            <input
              id="profile-user-email"
              type="email"
              value={props.draft}
              maxLength={USER_EMAIL_MAX}
              autoComplete="email"
              placeholder="Optional"
              disabled={props.pending}
              onChange={function (e) {
                props.onDraftChange(e.target.value);
              }}
              aria-invalid={props.fieldError ? true : undefined}
              aria-describedby={props.fieldError ? "profile-user-email-error" : "profile-user-email-help"}
              className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-m-text focus:outline-none focus:border-m-accent disabled:opacity-50"
            />
            {props.fieldError ? (
              <p id="profile-user-email-error" className="mt-1 text-xs text-alert-critical" role="alert">
                {props.fieldError}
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
              value={props.password}
              autoComplete="current-password"
              disabled={props.pending}
              onChange={function (e) {
                props.onPasswordChange(e.target.value);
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
          disabled={props.pending}
          className="px-3 py-2 rounded bg-m-accent text-m-on-accent text-sm font-medium hover:opacity-90 disabled:opacity-50"
        >
          Save
        </button>
        <button
          type="button"
          disabled={props.pending || (!props.hasEmail && !props.draft)}
          onClick={function () {
            props.onClear();
          }}
          className="px-3 py-2 rounded border border-m-border text-sm text-m-text hover:border-m-accent disabled:opacity-50"
        >
          Clear
        </button>
      </div>
    </form>
  );
}

export default function ProfileEmailForm() {
  const [maskedEmail, setMaskedEmail] = useState<string | null>(null);
  const [hasEmail, setHasEmail] = useState(false);
  const [pendingMaskedEmail, setPendingMaskedEmail] = useState<string | null>(null);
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
        setPendingMaskedEmail(out.data.pendingMaskedEmail ? String(out.data.pendingMaskedEmail) : null);
        if (out.data.pending && out.data.pendingMaskedEmail) {
          setNotice(SELF_EMAIL_CONFIRM_SENT);
        }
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
      let data: {
        error?: string;
        hasEmail?: boolean;
        maskedEmail?: string | null;
        pending?: boolean;
        pendingMaskedEmail?: string | null;
        notice?: string;
      } = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }
      if (!res.ok) {
        const field = adminUserEmailFieldError(data.error);
        if (field) {
          setFieldError(field);
          return;
        }
        setError(profileEmailPatchSaveMessage(res.status, data.error));
        return;
      }
      const masked = data.maskedEmail ? String(data.maskedEmail) : null;
      setHasEmail(!!data.hasEmail);
      setMaskedEmail(masked);
      setPendingMaskedEmail(data.pendingMaskedEmail ? String(data.pendingMaskedEmail) : null);
      setDraft("");
      setPassword("");
      if (data.pending) {
        setNotice(data.notice || SELF_EMAIL_CONFIRM_SENT);
      } else {
        setNotice(cleared || !data.hasEmail ? CLEAR_NOTICE : SAVE_NOTICE);
      }
    } catch {
      setError(SAVE_ERROR);
    } finally {
      setPending(false);
    }
  }

  if (loading) return <AskMikeAdminLoading label="Loading profile" />;
  if (loadError) return <AskMikeAdminErrorState error={loadError} />;

  return (
    <ProfileEmailFormView
      maskedEmail={maskedEmail}
      hasEmail={hasEmail}
      pendingMaskedEmail={pendingMaskedEmail}
      draft={draft}
      password={password}
      pending={pending}
      error={error}
      fieldError={fieldError}
      notice={notice}
      onDraftChange={function (value) {
        setDraft(value);
        setFieldError("");
        setNotice("");
      }}
      onPasswordChange={function (value) {
        setPassword(value);
        setError("");
        setNotice("");
      }}
      onSave={function () {
        void submit(draft, false);
      }}
      onClear={function () {
        void submit("", true);
      }}
    />
  );
}
