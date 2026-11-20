"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import AskMikeAdminErrorState from "../../components/admin/AskMikeAdminErrorState";
import AskMikeAdminLoading from "../../components/admin/AskMikeAdminLoading";
import { profileEmailPatchSaveMessage } from "../../lib/auth/profileEmailErrors";
import { PROFILE_EMAIL_CONFIRM_API, PROFILE_HREF } from "../../lib/auth/profileHref";
import { SELF_EMAIL_CONFIRM_INVALID } from "../../lib/auth/userEmail";

export default function ConfirmEmailClient() {
  const search = useSearchParams();
  const token = String(search.get("token") || "").trim();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(true);

  useEffect(
    function () {
      let cancelled = false;
      if (!token) {
        setBusy(false);
        setError(SELF_EMAIL_CONFIRM_INVALID);
        return;
      }
      fetch(PROFILE_EMAIL_CONFIRM_API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token }),
      })
        .then(function (res) {
          return res.json().then(function (data) {
            return { ok: res.ok, status: res.status, data: data };
          });
        })
        .then(function (out) {
          if (cancelled) return;
          if (!out.ok) {
            setError(profileEmailPatchSaveMessage(out.status, out.data && out.data.error));
            return;
          }
          setNotice(String((out.data && out.data.notice) || "Email confirmed."));
        })
        .catch(function () {
          if (!cancelled) setError(SELF_EMAIL_CONFIRM_INVALID);
        })
        .finally(function () {
          if (!cancelled) setBusy(false);
        });
      return function () {
        cancelled = true;
      };
    },
    [token]
  );

  if (busy) return <AskMikeAdminLoading label="Confirming email" />;
  if (error) return <AskMikeAdminErrorState error={error} />;

  return (
    <div className="max-w-3xl">
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Account</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-m-text">Email confirmed</h1>
      <p className="mt-2 text-sm text-alert-ok" role="status" data-testid="profile-email-confirm-notice">
        {notice}
      </p>
      <p className="mt-4 text-sm">
        <a href={PROFILE_HREF} className="text-m-accent hover:underline">
          Back to profile
        </a>
      </p>
    </div>
  );
}
