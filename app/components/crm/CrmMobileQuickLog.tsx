"use client";

import React, { useEffect, useState, type FormEvent } from "react";
import { fetchCrmAccounts } from "../../lib/crm/accountsClient";
import { fetchCrmContacts } from "../../lib/crm/contactsClient";
import {
  CRM_QUICK_LOG_SLOT,
  CRM_QUICK_LOG_TYPES,
  crmQuickLogSubmitLabel,
  crmQuickLogTypeLabel,
  parseCrmQuickLogType,
  type CrmQuickLogTarget,
  type CrmQuickLogType,
} from "../../lib/crm/quickLog";
import { postCrmQuickLog } from "../../lib/crm/quickLogClient";
import { requireCrmActivityWriteEntityType, type CrmActivityWriteEntityType } from "../../lib/crm/activityModel";
import { crmDisplayLabel, crmUserFacingError } from "../../lib/crm/userFacing";

type SearchHit = CrmQuickLogTarget;

function asWriteType(value: unknown): CrmActivityWriteEntityType {
  try {
    return requireCrmActivityWriteEntityType(value);
  } catch {
    return "account";
  }
}

/**
 * Mobile quick-log. Coder 5: import and mount in the Today mobile shell.
 * Standalone route: /crm/log. Writes POST /api/crm/activities.
 */
export default function CrmMobileQuickLog({
  entityType,
  entityId,
  entityName,
  nteCustomerId,
  noteType,
  onLogged,
}: {
  entityType?: string;
  entityId?: string;
  entityName?: string;
  nteCustomerId?: string;
  noteType?: string;
  onLogged?: (target: CrmQuickLogTarget, type: CrmQuickLogType) => void;
}) {
  const initialId = String(entityId || "").trim();
  const [kind, setKind] = useState<CrmActivityWriteEntityType>(asWriteType(entityType));
  const [target, setTarget] = useState<CrmQuickLogTarget | null>(
    initialId
      ? {
          entityType: asWriteType(entityType),
          entityId: initialId,
          entityName: String(entityName || "").trim() || initialId,
          nteCustomerId: String(nteCustomerId || "").trim() || (asWriteType(entityType) === "account" ? initialId : ""),
        }
      : null
  );
  const [type, setType] = useState<CrmQuickLogType>(parseCrmQuickLogType(noteType));
  const [body, setBody] = useState("");
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  useEffect(
    function () {
      if (target) {
        setHits([]);
        setSearching(false);
        return;
      }
      let cancelled = false;
      const handle = setTimeout(function () {
        setSearching(true);
        const load =
          kind === "contact"
            ? fetchCrmContacts({ q: query, lite: true, pageSize: 8 }).then(function (data) {
                return data.contacts.map(function (row) {
                  return {
                    entityType: "contact" as const,
                    entityId: row.id,
                    entityName: crmDisplayLabel(row.name, "", "Contact"),
                    nteCustomerId: row.nteCustomerId,
                  };
                });
              })
            : fetchCrmAccounts({ q: query, lite: true }).then(function (data) {
                return data.accounts.slice(0, 8).map(function (row) {
                  return {
                    entityType: "account" as const,
                    entityId: row.nteCustomerId,
                    entityName: crmDisplayLabel(row.name, row.nteCustomerId, "Account"),
                    nteCustomerId: row.nteCustomerId,
                  };
                });
              });
        load
          .then(function (next) {
            if (cancelled) return;
            setHits(next);
            setSearching(false);
          })
          .catch(function () {
            if (cancelled) return;
            setHits([]);
            setSearching(false);
          });
      }, 200);
      return function () {
        cancelled = true;
        clearTimeout(handle);
      };
    },
    [kind, query, target]
  );

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!target || !body.trim() || busy) return;
    setBusy(true);
    setError("");
    setSaved("");
    try {
      const result = await postCrmQuickLog({
        entityType: target.entityType,
        entityId: target.entityId,
        entityName: target.entityName,
        nteCustomerId: target.nteCustomerId,
        noteType: type,
        body: body,
      });
      if (!result.note) {
        setError(crmUserFacingError(result.error || "Failed to log activity"));
        return;
      }
      setBody("");
      setSaved(crmQuickLogTypeLabel(type) + " logged on " + crmDisplayLabel(target.entityName, "", target.entityType === "contact" ? "this contact" : "this account"));
      if (onLogged) onLogged(target, type);
    } catch (e: unknown) {
      setError(crmUserFacingError(e, "Failed to log activity"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      data-crm-slot={CRM_QUICK_LOG_SLOT}
      className="mt-5 space-y-4"
      aria-label="Quick log CRM activity"
    >
      <fieldset>
        <legend className="text-[11px] font-medium uppercase tracking-wide text-m-text-muted">Type</legend>
        <div role="radiogroup" aria-label="Activity type" className="mt-2 grid grid-cols-3 gap-2">
          {CRM_QUICK_LOG_TYPES.map(function (item) {
            const active = type === item;
            return (
              <button
                key={item}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={function () {
                  setType(item);
                  setSaved("");
                }}
                className={`inline-flex min-h-12 items-center justify-center rounded-xl px-3 text-sm font-semibold ${
                  active
                    ? "bg-m-accent text-m-on-accent"
                    : "border border-m-border bg-m-card text-white hover:border-m-accent/70"
                }`}
              >
                {crmQuickLogTypeLabel(item)}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div>
        <p className="text-[11px] font-medium uppercase tracking-wide text-m-text-muted">Who</p>
        {target ? (
          <div className="mt-2 flex min-h-12 items-center justify-between gap-3 rounded-xl border border-m-accent/40 bg-m-card px-3">
            <p className="min-w-0 truncate text-sm font-medium text-white">
              {crmDisplayLabel(target.entityName, "", target.entityType === "contact" ? "Contact" : "Account")}
              <span className="ml-2 text-xs font-normal capitalize text-m-text-muted">{target.entityType}</span>
            </p>
            <button
              type="button"
              className="shrink-0 text-sm font-medium text-m-accent"
              onClick={function () {
                setTarget(null);
                setSaved("");
              }}
            >
              Change
            </button>
          </div>
        ) : (
          <>
            <div role="radiogroup" aria-label="Who to log against" className="mt-2 grid grid-cols-2 gap-2">
              {(["account", "contact"] as CrmActivityWriteEntityType[]).map(function (item) {
                const active = kind === item;
                return (
                  <button
                    key={item}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={function () {
                      setKind(item);
                      setHits([]);
                    }}
                    className={`inline-flex min-h-12 items-center justify-center rounded-xl px-3 text-sm font-semibold capitalize ${
                      active
                        ? "bg-m-card text-white"
                        : "border border-m-border text-m-text hover:border-m-accent/70"
                    }`}
                  >
                    {item === "account" ? "Account" : "Contact"}
                  </button>
                );
              })}
            </div>
            <label className="mt-2 block">
              <span className="sr-only">Search {kind === "contact" ? "contacts" : "accounts"}</span>
              <input
                value={query}
                onChange={function (e) {
                  setQuery(e.target.value);
                }}
                className="ui-input min-h-12 text-base"
                placeholder={kind === "contact" ? "Search contacts" : "Search accounts"}
                autoComplete="off"
                autoCapitalize="off"
                enterKeyHint="search"
              />
            </label>
            {searching ? <p className="mt-2 text-sm text-m-text-muted">Searching…</p> : null}
            {hits.length ? (
              <ul className="mt-2 divide-y divide-m-border overflow-hidden rounded-xl border border-m-border">
                {hits.map(function (hit) {
                  return (
                    <li key={hit.entityType + ":" + hit.entityId}>
                      <button
                        type="button"
                        className="flex min-h-12 w-full items-center justify-between gap-3 px-3 text-left hover:bg-m-card"
                        onClick={function () {
                          setTarget(hit);
                          setSaved("");
                        }}
                      >
                        <span className="min-w-0 truncate text-sm font-medium text-white">
                          {crmDisplayLabel(hit.entityName, "", hit.entityType === "contact" ? "Contact" : "Account")}
                        </span>
                        <span className="shrink-0 text-xs capitalize text-m-text-muted">{hit.entityType}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {!searching && hits.length === 0 ? (
              <p className="mt-2 text-sm text-m-text-muted">
                {query.trim() ? "No matches. Try a shorter name." : "Type a name to pick who you just talked to."}
              </p>
            ) : null}
          </>
        )}
      </div>

      <label className="block">
        <span className="text-[11px] font-medium uppercase tracking-wide text-m-text-muted">
          {crmQuickLogTypeLabel(type)}
        </span>
        <textarea
          value={body}
          onChange={function (e) {
            setBody(e.target.value);
            setSaved("");
          }}
          rows={3}
          className="ui-input mt-2 min-h-[5.5rem] w-full text-base"
          placeholder={
            type === "call" ? "Left voicemail / talked about…" : type === "email" ? "Sent / replied…" : "Quick note…"
          }
        />
      </label>

      <button
        type="submit"
        className="ui-btn-primary min-h-12 w-full text-base"
        disabled={busy || !target || !body.trim()}
      >
        {busy ? "Saving…" : crmQuickLogSubmitLabel(type)}
      </button>

      {error ? (
        <p className="text-sm text-red-300" role="alert">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p className="text-sm text-m-accent" role="status">
          {saved}
        </p>
      ) : null}
    </form>
  );
}
