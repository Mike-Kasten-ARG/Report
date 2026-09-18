"use client";

import { useEffect, useState, type FormEvent } from "react";
import { fetchCrmAccounts } from "../../lib/crm/accountsClient";
import type { CrmAccount } from "../../lib/crm/accountsModel";
import type { CrmActivityNoteType } from "../../lib/crm/activityModel";
import { CRM_FIELD_ACTIVITY_TYPES, crmFieldActivityTypeLabel } from "../../lib/crm/fieldPath";
import { logFieldActivity } from "../../lib/crm/fieldPathClient";
import CrmFieldVoiceButton from "./CrmFieldVoiceButton";

export type FieldLogPreset = {
  accountId?: string;
  accountName?: string;
  opportunityId?: string;
  opportunityName?: string;
  type?: CrmActivityNoteType;
};

export default function CrmFieldLogSheet({
  open,
  preset,
  onClose,
  onLogged,
}: {
  open: boolean;
  preset: FieldLogPreset;
  onClose: () => void;
  onLogged: () => void;
}) {
  const [type, setType] = useState<CrmActivityNoteType>(preset.type || "call");
  const [body, setBody] = useState("");
  const [accountId, setAccountId] = useState(preset.accountId || "");
  const [accountName, setAccountName] = useState(preset.accountName || "");
  const [opportunityId, setOpportunityId] = useState(preset.opportunityId || "");
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<CrmAccount[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(
    function () {
      if (!open) return;
      setType(preset.type || "call");
      setBody("");
      setAccountId(preset.accountId || "");
      setAccountName(preset.accountName || "");
      setOpportunityId(preset.opportunityId || "");
      setQ(preset.accountName || "");
      setHits([]);
      setError("");
    },
    [open, preset.accountId, preset.accountName, preset.opportunityId, preset.type]
  );

  useEffect(
    function () {
      if (!open) return;
      const needle = q.trim();
      if (needle.length < 2 || (accountId && needle === accountName)) {
        setHits([]);
        return;
      }
      let cancelled = false;
      fetchCrmAccounts({ q: needle, lite: true }).then(function (data) {
        if (cancelled) return;
        setHits(data.accounts.slice(0, 6));
      });
      return function () {
        cancelled = true;
      };
    },
    [accountId, accountName, open, q]
  );

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!body.trim() || busy) return;
    if (!accountId && !opportunityId) {
      setError("Pick an account first");
      return;
    }
    setBusy(true);
    setError("");
    const result = await logFieldActivity({
      accountId: accountId,
      opportunityId: opportunityId,
      entityName: accountName,
      type: type,
      body: body,
    });
    setBusy(false);
    if (!result.activity && result.error) {
      setError(result.error);
      return;
    }
    onLogged();
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-m-dark/95" role="dialog" aria-modal="true" aria-label="Log activity">
      <div
        className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-3 sm:mx-auto sm:w-full sm:max-w-lg"
        style={{
          paddingTop: "max(0.75rem, env(safe-area-inset-top, 0px))",
          paddingBottom: "max(1rem, env(safe-area-inset-bottom, 0px))",
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-white">Log in under 10 seconds</h2>
          <button type="button" className="ui-btn min-h-11 px-3" onClick={onClose}>
            Close
          </button>
        </div>
        <form onSubmit={onSubmit} className="mt-4 flex min-h-0 flex-1 flex-col gap-3">
          <div className="grid grid-cols-3 gap-2">
            {CRM_FIELD_ACTIVITY_TYPES.map(function (option) {
              const active = type === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={function () {
                    setType(option);
                  }}
                  className={
                    "min-h-11 rounded-xl border text-sm font-semibold " +
                    (active
                      ? "border-m-accent bg-m-accent text-m-on-accent"
                      : "border-m-border bg-m-card text-white")
                  }
                >
                  {crmFieldActivityTypeLabel(option)}
                </button>
              );
            })}
          </div>
          <label className="block text-[11px] uppercase tracking-wide text-m-text-muted">
            Account
            <input
              value={q}
              onChange={function (event) {
                setQ(event.target.value);
                if (accountId) {
                  setAccountId("");
                  setAccountName("");
                }
              }}
              className="ui-input mt-1 w-full"
              placeholder="Search the book"
              autoComplete="off"
            />
          </label>
          {opportunityId ? (
            <p className="text-xs text-m-text-muted">
              Also logging on opportunity <span className="text-white">{preset.opportunityName || opportunityId}</span>
            </p>
          ) : null}
          {hits.length ? (
            <ul className="max-h-40 space-y-1 overflow-y-auto">
              {hits.map(function (account) {
                return (
                  <li key={account.nteCustomerId}>
                    <button
                      type="button"
                      className="w-full rounded-lg border border-m-border bg-m-card px-3 py-2 text-left text-sm text-white"
                      onClick={function () {
                        setAccountId(account.nteCustomerId);
                        setAccountName(account.name);
                        setQ(account.name);
                        setHits([]);
                      }}
                    >
                      {account.name || account.nteCustomerId}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
          <label className="block flex-1 text-[11px] uppercase tracking-wide text-m-text-muted">
            What happened
            <textarea
              value={body}
              onChange={function (event) {
                setBody(event.target.value);
              }}
              rows={5}
              className="ui-input mt-1 min-h-[8rem] w-full"
              placeholder="Left voicemail. Call back after lunch."
              autoFocus
            />
          </label>
          <CrmFieldVoiceButton value={body} onChange={setBody} />
          {error ? (
            <p className="text-sm text-red-300" role="alert">
              {error}
            </p>
          ) : null}
          <button type="submit" className="ui-btn-primary min-h-12 w-full text-base" disabled={busy || !body.trim()}>
            {busy ? "Saving…" : "Save " + crmFieldActivityTypeLabel(type).toLowerCase()}
          </button>
        </form>
      </div>
    </div>
  );
}
