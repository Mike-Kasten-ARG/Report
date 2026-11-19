"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import CustomerContextDrawer from "../../components/collections/CustomerContextDrawer";
import { UiEmpty, UiLoading } from "../../components/UiStates";
import { noteTypeLabel, parseNoteType, parseNoteTypeFilter, type CollectionNoteType } from "../../lib/collections/noteModel";
import { collectionsNotesHref } from "../../lib/collections/routes";
import type { CollectionNote } from "../../lib/collections/types";
import { formatDateTimeET } from "../../lib/format/datetime";
import { PUBLIC_UI_ERROR_MESSAGE, apiUiErrorText } from "../../lib/http/publicErrorMessage";

function fmtStamp(value: string) {
  return formatDateTimeET(value);
}

function invoiceLabel(row: CollectionNote) {
  const ids = Array.isArray(row.invoiceIds) && row.invoiceIds.length ? row.invoiceIds : row.invoiceNum ? [row.invoiceNum] : [];
  return ids.join(", ");
}

export default function CollectionNotesClient() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const typeParam = parseNoteTypeFilter(searchParams.get("type"));
  const customerParam = String(searchParams.get("customer") || "").trim();
  const nameParam = String(searchParams.get("name") || "").trim();
  const [notes, setNotes] = useState<CollectionNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draftCustomer, setDraftCustomer] = useState(customerParam);
  const [draftName, setDraftName] = useState(nameParam);
  const [drawer, setDrawer] = useState<{ customerId: string; customerName: string } | null>(
    customerParam ? { customerId: customerParam, customerName: nameParam || customerParam } : null
  );

  const typeKey = typeParam || "all";

  const setType = useCallback(
    function (next: "all" | CollectionNoteType) {
      const params = new URLSearchParams(searchParams.toString());
      if (!next || next === "all") params.delete("type");
      else params.set("type", next);
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  const load = useCallback(
    function () {
      let cancelled = false;
      setLoading(true);
      setError(null);
      const href = "/api/collections/notes?limit=200" + (typeParam ? "&type=" + encodeURIComponent(typeParam) : "");
      fetch(href, { cache: "no-store" })
        .then(function (res) {
          return res.json().then(
            function (body) {
              return { ok: res.ok, status: res.status, body: body as { notes?: CollectionNote[]; error?: string } };
            },
            function () {
              return {
                ok: res.ok,
                status: res.status,
                body: { error: PUBLIC_UI_ERROR_MESSAGE } as { notes?: CollectionNote[]; error?: string },
              };
            }
          );
        })
        .then(function (res) {
          if (cancelled) return;
          if (!res.ok || res.body.error) {
            setError(apiUiErrorText(res.body.error || PUBLIC_UI_ERROR_MESSAGE, res.status));
            setNotes([]);
          } else {
            setNotes(
              (Array.isArray(res.body.notes) ? res.body.notes : []).map(function (row) {
                return {
                  ...row,
                  noteType: parseNoteType(row.noteType),
                  invoiceIds: Array.isArray(row.invoiceIds) ? row.invoiceIds : row.invoiceNum ? [row.invoiceNum] : [],
                };
              })
            );
          }
          setLoading(false);
        })
        .catch(function (err) {
          if (cancelled) return;
          setError(PUBLIC_UI_ERROR_MESSAGE);
          setLoading(false);
        });
      return function () {
        cancelled = true;
      };
    },
    [typeParam]
  );

  useEffect(
    function () {
      return load();
    },
    [load]
  );

  useEffect(
    function () {
      if (!customerParam) return;
      setDrawer({ customerId: customerParam, customerName: nameParam || customerParam });
      setDraftCustomer(customerParam);
      setDraftName(nameParam);
    },
    [customerParam, nameParam]
  );

  const rows = useMemo(
    function () {
      if (!typeParam) return notes;
      return notes.filter(function (row) {
        return row.noteType === typeParam;
      });
    },
    [notes, typeParam]
  );

  function openCustomer(customerId: string, customerName: string) {
    const id = String(customerId || "").trim();
    if (!id) return;
    const name = String(customerName || id).trim();
    setDrawer({ customerId: id, customerName: name });
    router.replace(collectionsNotesHref({ customer: id, name: name, type: typeParam }));
  }

  if (loading && !notes.length && !error) {
    return <UiLoading label="Loading collection notes" />;
  }

  return (
    <div>
      <div className="mb-6">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Ask Mike Collections</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">Promise notes and call logs</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
          Tenant-scoped history for collectors. Add a promise note or call log from this page, the Task List, or
          Letters customer context. Timestamp and session user are stored with each row.
        </p>
      </div>

      <form
        className="mb-6 flex flex-wrap items-end gap-3"
        onSubmit={function (event) {
          event.preventDefault();
          openCustomer(draftCustomer, draftName);
        }}
      >
        <label className="flex min-w-[10rem] flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
          Customer #
          <input
            className="ui-input"
            value={draftCustomer}
            onChange={function (event) {
              setDraftCustomer(event.target.value);
            }}
            placeholder="Cust num"
          />
        </label>
        <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
          Customer name
          <input
            className="ui-input"
            value={draftName}
            onChange={function (event) {
              setDraftName(event.target.value);
            }}
            placeholder="Optional display name"
          />
        </label>
        <button type="submit" className="ui-btn-primary" disabled={!draftCustomer.trim()}>
          Open notes
        </button>
      </form>

      <div className="mb-4 inline-flex rounded-lg border border-m-border p-0.5" role="tablist" aria-label="Note type">
        {(["all", "call_log", "promise_note", "exception_note"] as const).map(function (id) {
          const selected = typeKey === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={selected}
              className={"min-h-11 rounded-md px-4 text-sm " + (selected ? "bg-m-card text-white" : "text-m-text-muted hover:text-white")}
              onClick={function () {
                setType(id);
              }}
            >
              {id === "all" ? "All" : noteTypeLabel(id)}
            </button>
          );
        })}
      </div>

      {error ? (
        <div className="mb-4 ui-error" role="alert">
          <p className="text-sm text-red-200">{error}</p>
        </div>
      ) : null}
      {loading ? <p className="mb-3 text-xs text-m-text-muted">Refreshing…</p> : null}

      {!loading && !rows.length ? (
        <UiEmpty>
          No {typeParam ? noteTypeLabel(typeParam).toLowerCase() + "s" : "notes"} yet. Open a customer from Task List,
          Letters, or the form above to add one.
        </UiEmpty>
      ) : rows.length ? (
        <div className="ui-card overflow-hidden">
          <div className="overflow-x-auto table-scroll">
            <table className="w-full min-w-[56rem] text-sm">
              <thead>
                <tr className="border-b border-m-border bg-m-card">
                  <th className="px-4 py-3 text-left text-m-text-muted">When</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Type</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Customer</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Note</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Links</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">User</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(function (row) {
                  const invoices = invoiceLabel(row);
                  return (
                    <tr key={row.id} className="border-b border-m-border/50 hover:bg-white/[0.03]">
                      <td className="px-4 py-3 whitespace-nowrap text-white/90">{fmtStamp(row.createdAt)}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-white">{noteTypeLabel(row.noteType)}</td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          className="text-left text-m-accent hover:underline"
                          onClick={function () {
                            openCustomer(row.customerId, row.customerName);
                          }}
                        >
                          {row.customerName}
                        </button>
                        <span className="block text-xs text-m-text-muted">{row.customerId}</span>
                      </td>
                      <td className="px-4 py-3 text-white">
                        <p className="max-w-xl whitespace-pre-wrap">{row.body}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-m-text-muted">
                        {invoices ? <div>Inv {invoices}</div> : null}
                        {row.promiseId ? <div>PTP {row.promiseId.slice(0, 8)}</div> : null}
                        {!invoices && !row.promiseId ? "—" : null}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-white/90">{row.createdBy || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <CustomerContextDrawer
        open={!!drawer}
        onClose={function () {
          setDrawer(null);
          const params = new URLSearchParams(searchParams.toString());
          params.delete("customer");
          params.delete("name");
          const qs = params.toString();
          router.replace(qs ? pathname + "?" + qs : pathname);
          load();
        }}
        customerId={drawer ? drawer.customerId : ""}
        customerName={drawer ? drawer.customerName : ""}
        defaultNoteType={typeParam || undefined}
      />
    </div>
  );
}
