"use client";

import { useEffect, useMemo, useState } from "react";
import { UiEmpty, UiError, UiLoading } from "../../components/UiStates";
import CollectionCustomerDrawer from "../../components/collections/CollectionCustomerDrawer";
import PromiseNotesPanel from "../../components/collections/PromiseNotesPanel";
import CollectionsCreateTaskForm from "../../components/CollectionsCreateTaskForm";
import Customer360Link from "../../components/Customer360Link";
import { collectionsBucketHref, collectionsBucketLabel, type CollectionsBucket } from "../../lib/collections/buckets";
import { emptyBrokenPtpLookup, fetchBrokenPtpLookup, type BrokenPtpLookup } from "../../lib/collections/brokenPtp";
import { fetchLetterCustomers, type LetterCustomer } from "../../lib/collections/invoiceShape";
import LetterBlastPanel from "../../components/collections/LetterBlastPanel";
import LetterSendHistory from "../../components/collections/LetterSendHistory";
import { selectedBlastPacksFromWorklist } from "../../lib/collections/letterBlast";
import {
  STUB_LETTER_TYPES,
  assignCollectionLetters,
  buildLetterActionBody,
  fetchLetterTypes,
  printCollectionLettersPdf,
  triggerPdfDownload,
  type LetterType,
} from "../../lib/collections/letterClient";
import {
  filterLetterCustomers,
  letterSearchCards,
  letterSearchEmptyCopy,
} from "../../lib/collections/letterSearchScope";
import {
  WORKLIST_PRIORITY_FORMULA,
  formatPriorityScore,
  priorityFormulaLabel,
  rankLetterCustomers,
} from "../../lib/collections/worklistPriority";
import { formatDate, formatMoneyCompact } from "../../lib/format/display";

function fmtDate(value: string | null): string {
  return formatDate(value, "—");
}

function compactMoney(n: number) {
  return formatMoneyCompact(n, "$0");
}

function compactCount(n: number) {
  return (n || 0).toLocaleString("en-US");
}

function sharedCustomerId(customers: LetterCustomer[], selected: Record<string, boolean>): string | null {
  let found: string | null = null;
  for (let i = 0; i < customers.length; i++) {
    const invoices = customers[i].invoices;
    for (let j = 0; j < invoices.length; j++) {
      if (!selected[invoices[j].id]) continue;
      const id = invoices[j].customerId;
      if (!found) found = id;
      else if (found !== id) return null;
    }
  }
  return found;
}

export default function CollectionLettersClient({
  bucket,
  customer,
}: {
  bucket: CollectionsBucket | null;
  customer?: string;
}) {
  const [customers, setCustomers] = useState<LetterCustomer[]>([]);
  const [ptpLookup, setPtpLookup] = useState<BrokenPtpLookup>(function () {
    return emptyBrokenPtpLookup();
  });
  const [invoiceCount, setInvoiceCount] = useState(0);
  const [balance, setBalance] = useState(0);
  const [source, setSource] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [types, setTypes] = useState<LetterType[]>(STUB_LETTER_TYPES);
  const [typesStub, setTypesStub] = useState(true);
  const [typesNote, setTypesNote] = useState<string | null>(null);
  const [typeId, setTypeId] = useState(STUB_LETTER_TYPES[0] ? STUB_LETTER_TYPES[0].id : "");

  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState(customer || "");
  const [drawerCustomer, setDrawerCustomer] = useState<LetterCustomer | null>(null);
  const [createCustomer, setCreateCustomer] = useState<LetterCustomer | null>(null);
  const [showCreate, setShowCreate] = useState(true);
  const [busy, setBusy] = useState<"assign" | "print" | "blast" | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showBlast, setShowBlast] = useState(false);
  const [historyRefresh, setHistoryRefresh] = useState(0);

  useEffect(
    function () {
      let cancelled = false;
      setLoading(true);
      setLoadError(null);
      setSelected({});
      setShowBlast(false);
      setPtpLookup(emptyBrokenPtpLookup());
      fetchBrokenPtpLookup().then(function (ptp) {
        if (cancelled) return;
        setPtpLookup(ptp);
      });
      fetchLetterTypes().then(function (letterTypes) {
        if (cancelled) return;
        setTypes(letterTypes.status === 401 ? [] : letterTypes.types);
        setTypesStub(letterTypes.stub);
        setTypesNote(
          letterTypes.status === 401
            ? null
            : letterTypes.stub
              ? letterTypes.error || "Letter types fallback in use."
              : null
        );
        setTypeId(function (current) {
          if (current) {
            for (let i = 0; i < letterTypes.types.length; i++) {
              if (letterTypes.types[i].id === current) return current;
            }
          }
          return letterTypes.types[0] ? letterTypes.types[0].id : "";
        });
      });
      fetchLetterCustomers(bucket, fetch, { lite: false })
        .then(function (invoices) {
          if (cancelled) return;
          setCustomers(invoices.customers);
          setInvoiceCount(invoices.invoiceCount);
          setBalance(invoices.balance);
          setSource(invoices.source);
          setLoadError(invoices.status === 401 ? "Unauthorized" : invoices.error);
          setLoading(false);
        })
        .catch(function () {
          if (cancelled) return;
          setLoadError("Failed to load invoices");
          setLoading(false);
        });
      return function () {
        cancelled = true;
      };
    },
    [bucket]
  );

  useEffect(
    function () {
      setQuery(customer || "");
    },
    [customer]
  );

  useEffect(
    function () {
      const key = String(customer || "").trim().toLowerCase();
      if (!key || !customers.length) return;
      setOpen(function (prev) {
        const next = Object.assign({}, prev);
        let changed = false;
        for (let i = 0; i < customers.length; i++) {
          const row = customers[i];
          if (row.id.toLowerCase() === key || row.name.toLowerCase() === key) {
            if (!next[row.id]) {
              next[row.id] = true;
              changed = true;
            }
          }
        }
        return changed ? next : prev;
      });
    },
    [customer, customers]
  );

  const ranked = useMemo(
    function () {
      return rankLetterCustomers(customers, ptpLookup);
    },
    [customers, ptpLookup]
  );

  const filtered = useMemo(
    function () {
      return filterLetterCustomers(ranked, query);
    },
    [ranked, query]
  );

  const cards = useMemo(
    function () {
      return letterSearchCards({
        query: query,
        filtered: filtered,
        bookInvoiceCount: invoiceCount,
        bookBalance: balance,
      });
    },
    [query, filtered, invoiceCount, balance]
  );

  const selectedIds = useMemo(
    function () {
      const ids: string[] = [];
      for (let i = 0; i < customers.length; i++) {
        const invoices = customers[i].invoices;
        for (let j = 0; j < invoices.length; j++) {
          if (selected[invoices[j].id]) ids.push(invoices[j].id);
        }
      }
      return ids;
    },
    [customers, selected]
  );

  const selectedType = useMemo(
    function () {
      for (let i = 0; i < types.length; i++) {
        if (types[i].id === typeId) return types[i];
      }
      return types[0] || null;
    },
    [types, typeId]
  );

  const selectedPacks = useMemo(
    function () {
      return selectedBlastPacksFromWorklist(customers, selected);
    },
    [customers, selected]
  );

  function toggleOpen(id: string) {
    setOpen(function (prev) {
      return Object.assign({}, prev, { [id]: !prev[id] });
    });
  }

  function toggleInvoice(id: string) {
    setSelected(function (prev) {
      return Object.assign({}, prev, { [id]: !prev[id] });
    });
  }

  function toggleCustomer(customer: LetterCustomer) {
    const ids = customer.invoices.map(function (invoice) {
      return invoice.id;
    });
    let allOn = ids.length > 0;
    for (let i = 0; i < ids.length; i++) {
      if (!selected[ids[i]]) {
        allOn = false;
        break;
      }
    }
    setSelected(function (prev) {
      const next = Object.assign({}, prev);
      for (let i = 0; i < ids.length; i++) next[ids[i]] = !allOn;
      return next;
    });
    if (!open[customer.id]) {
      setOpen(function (prev) {
        return Object.assign({}, prev, { [customer.id]: true });
      });
    }
  }

  function selectedOnCustomer(customer: LetterCustomer): number {
    let n = 0;
    for (let i = 0; i < customer.invoices.length; i++) {
      if (selected[customer.invoices[i].id]) n += 1;
    }
    return n;
  }

  async function runAssign() {
    if (!selectedType) {
      setActionError("Pick a collection letter type.");
      return;
    }
    if (!selectedIds.length) {
      setActionError("Select at least one invoice.");
      return;
    }
    setBusy("assign");
    setActionError(null);
    setFlash(null);
    const body = buildLetterActionBody(selectedType, selectedIds, sharedCustomerId(customers, selected));
    const result = await assignCollectionLetters(body);
    setBusy(null);
    if (result.status === 401) {
      setActionError("Unauthorized");
      return;
    }
    if (result.ok) {
      setFlash(
        "Assigned " +
          selectedType.name +
          " to " +
          body.invoiceIds.length +
          " invoice" +
          (body.invoiceIds.length === 1 ? "" : "s") +
          (result.assignmentId ? " · " + result.assignmentId : "") +
          "."
      );
      return;
    }
    setActionError(result.error || "Assign failed.");
  }

  async function runPrint() {
    if (!selectedType) {
      setActionError("Pick a collection letter type.");
      return;
    }
    if (!selectedIds.length) {
      setActionError("Select at least one invoice.");
      return;
    }
    setBusy("print");
    setActionError(null);
    setFlash(null);
    const body = buildLetterActionBody(selectedType, selectedIds, sharedCustomerId(customers, selected));
    const printed = await printCollectionLettersPdf(body);
    setBusy(null);
    if (!printed.ok) {
      setActionError(printed.status === 401 ? "Unauthorized" : printed.error);
      return;
    }
    if (printed.kind === "pdf") {
      triggerPdfDownload(printed.blob, printed.filename);
      setFlash(
        "Printed " +
          selectedType.name +
          " for " +
          body.invoiceIds.length +
          " invoice" +
          (body.invoiceIds.length === 1 ? "" : "s") +
          "."
      );
      return;
    }
    if (printed.kind === "url") {
      window.open(printed.url, "_blank", "noopener,noreferrer");
      setFlash("Opened PDF for " + selectedType.name + ".");
      return;
    }
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <label className="min-w-[12rem] max-w-xl flex-1">
          <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-m-text-muted">Find customer</span>
          <input
            className="ui-input"
            value={query}
            onChange={function (event) {
              setQuery(event.target.value);
            }}
            placeholder="Name or customer #"
          />
        </label>
        <button
          type="button"
          className="ui-btn-primary"
          aria-expanded={showCreate}
          onClick={function () {
            setCreateCustomer(null);
            setShowCreate(function (open) {
              return !open;
            });
          }}
        >
          {showCreate && !createCustomer ? "Hide create task" : "Create a task"}
        </button>
      </div>
      <p className="mb-5 max-w-xl text-xs text-m-text-muted">
        Sorted by <code className="text-m-text/80">{WORKLIST_PRIORITY_FORMULA}</code>
        . Aging band 1–5 (0-30 → 120+). Broken PTP is
        <code className="mx-1 text-m-text/80">(1 + brokenPromiseCount)</code>
        from this tenant’s promise summary.
      </p>

      {showCreate ? (
        <div className="mb-5">
          <CollectionsCreateTaskForm
            customerId={createCustomer ? createCustomer.id : ""}
            customerName={createCustomer ? createCustomer.name : ""}
            customers={
              customers.length
                ? customers.map(function (customer) {
                    return { id: customer.id, name: customer.name };
                  })
                : undefined
            }
            onCreated={function () {
              setFlash(
                "Follow-up scheduled" +
                  (createCustomer ? " for " + createCustomer.name : "") +
                  ". Open Task List calendar to see it."
              );
              setCreateCustomer(null);
            }}
          />
        </div>
      ) : null}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="ui-card px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Bucket</p>
          <p className="mt-1 text-lg font-semibold text-m-text">{collectionsBucketLabel(bucket)}</p>
        </div>
        <div className="ui-card px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Customers</p>
          <p className="mt-1 text-lg font-semibold text-m-text">{compactCount(cards.customerCount)}</p>
        </div>
        <div className="ui-card px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Invoices</p>
          <p className="mt-1 text-lg font-semibold text-m-text">{compactCount(cards.invoiceCount)}</p>
        </div>
        <div className="ui-card px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Open balance</p>
          <p className="mt-1 text-lg font-semibold text-m-text">{compactMoney(cards.balance)}</p>
        </div>
      </div>

      <div className="doc-form mb-5 flex flex-col gap-3 p-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-end">
          <label className="sm:w-64">
            <span className="doc-label">Letter type</span>
            <select
              className="doc-input"
              value={typeId}
              onChange={function (event) {
                setTypeId(event.target.value);
              }}
            >
              {types.map(function (type) {
                return (
                  <option key={type.id} value={type.id}>
                    {type.name}
                  </option>
                );
              })}
            </select>
          </label>
          <p className="text-sm text-m-text-muted">
            {selectedIds.length
              ? compactCount(selectedIds.length) +
                " invoice" +
                (selectedIds.length === 1 ? "" : "s") +
                " · " +
                compactCount(selectedPacks.length) +
                " customer" +
                (selectedPacks.length === 1 ? "" : "s")
              : "No invoices selected"}
            {selectedIds.length ? " · all selected invoices print" : ""}
            {selectedIds.length > 40 ? " · invoice table continues across pages" : ""}
            {typesStub ? " · letter types stubbed" : ""}
            {selectedIds.length ? " · one letter per customer" : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="ui-btn" disabled={!!busy || !selectedIds.length} onClick={runAssign}>
            {busy === "assign" ? "Assigning…" : "Assign letter type"}
          </button>
          <button
            type="button"
            className="ui-btn"
            disabled={!!busy || !selectedPacks.length}
            onClick={function () {
              setActionError(null);
              setShowBlast(true);
            }}
          >
            Blast email
          </button>
          <button type="button" className="ui-btn-primary" disabled={!!busy || !selectedIds.length} onClick={runPrint}>
            {busy === "print" ? "Printing…" : "Print PDF"}
          </button>
        </div>
      </div>

      {showBlast ? (
        <LetterBlastPanel
          letterType={selectedType}
          packs={selectedPacks}
          busy={busy === "blast"}
          onBusy={function (next) {
            setBusy(next ? "blast" : null);
          }}
          onClose={function () {
            if (busy === "blast") return;
            setShowBlast(false);
          }}
          onFlash={function (message) {
            setFlash(message);
          }}
          onError={function (message) {
            setActionError(message || null);
          }}
          onRecorded={function () {
            setHistoryRefresh(function (n) {
              return n + 1;
            });
          }}
        />
      ) : null}

      {typesNote ? (
        <p className="mb-4 rounded-lg border border-m-border bg-m-card/50 px-3 py-2 text-xs text-m-text-muted">{typesNote}</p>
      ) : null}
      {flash ? (
        <p className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-950/20 px-3 py-2 text-sm text-emerald-200" role="status">
          {flash}
        </p>
      ) : null}
      {actionError ? (
        <div className="mb-4">
          <UiError error={actionError} />
        </div>
      ) : null}

      {loading ? <UiLoading label="Loading collection letters" /> : null}
      {!loading && loadError && !customers.length ? (
        <div className="mb-5">
          <UiError title="Collection letters" error={loadError} />
          {loadError === "Unauthorized" ? null : (
            <p className="mt-3 text-sm text-m-text-muted">
              You can still create a follow-up task with a customer # and date.
            </p>
          )}
        </div>
      ) : null}
      {!loading && !loadError && !filtered.length ? (
        <UiEmpty>
          {letterSearchEmptyCopy({
            query: query,
            bucketLabel: collectionsBucketLabel(bucket),
          })}
        </UiEmpty>
      ) : null}

      {!loading && filtered.length ? (
        <ul className="space-y-3" aria-label="Collection letter customers sorted by worklist priority">
          {filtered.map(function (customer) {
            const expanded = !!open[customer.id];
            const picked = selectedOnCustomer(customer);
            const allOn = picked === customer.invoices.length && customer.invoices.length > 0;
            return (
              <li key={customer.id} className="ui-card overflow-hidden">
                <div className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-stretch sm:px-4">
                  <div className="flex min-w-0 flex-1 items-stretch gap-2">
                    <label className="flex items-center px-1">
                      <span className="sr-only">Select all invoices for {customer.name}</span>
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-m-accent"
                        checked={allOn}
                        ref={function (el) {
                          if (el) el.indeterminate = picked > 0 && !allOn;
                        }}
                        onChange={function () {
                          toggleCustomer(customer);
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center gap-3 py-1 text-left"
                      aria-expanded={expanded}
                      onClick={function () {
                        toggleOpen(customer.id);
                      }}
                    >
                      <span aria-hidden="true" className="w-4 text-m-text-muted">
                        {expanded ? "▾" : "▸"}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-m-text">{customer.name}</span>
                        <span className="block truncate text-xs text-m-text-muted">
                          {customer.id}
                          {picked ? " · " + picked + " selected" : ""}
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-xs text-m-text-muted">
                        {compactCount(customer.invoiceCount)} inv
                        <span className="mt-0.5 block text-sm text-m-text">{compactMoney(customer.balance)}</span>
                      </span>
                      <span
                        className="shrink-0 text-right"
                        title={priorityFormulaLabel({
                          dollars: customer.balance,
                          agingBand: customer.agingBand,
                          brokenPtp: customer.brokenPtp,
                          brokenPtpSource: customer.brokenPtpSource,
                        })}
                      >
                        <span className="block text-[10px] uppercase tracking-wide text-m-accent">Priority</span>
                        <span className="block text-sm font-semibold text-m-text">{formatPriorityScore(customer.priorityScore)}</span>
                        <span className="hidden text-[10px] text-m-text-muted lg:block">
                          band {customer.agingBand}
                          {customer.brokenPtpSource === "coder5" ? " · " + customer.brokenPtp + " PTP" : ""}
                        </span>
                      </span>
                    </button>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2 pl-8 sm:items-center sm:pl-0">
                    <Customer360Link
                      customerId={customer.id}
                      badge={false}
                      className="ui-btn shrink-0 px-3 text-xs"
                    >
                      360
                    </Customer360Link>
                    <button
                      type="button"
                      className="ui-btn shrink-0 px-3 text-xs"
                      title="Promise notes and call logs"
                      aria-label={"Open promise notes and call logs for " + customer.name}
                      onClick={function () {
                        setDrawerCustomer(customer);
                      }}
                    >
                      Notes
                    </button>
                    <button
                      type="button"
                      className="ui-btn shrink-0 px-3 text-xs"
                      onClick={function () {
                        setCreateCustomer(customer);
                        setShowCreate(true);
                      }}
                    >
                      Create task
                    </button>
                  </div>
                </div>
                {expanded ? (
                  <div className="border-t border-m-border/70">
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-m-border">
                            <th className="w-10 px-3 py-2" />
                            <th className="px-3 py-2 text-left">Invoice</th>
                            <th className="hidden px-3 py-2 text-left sm:table-cell">Invoice date</th>
                            <th className="px-3 py-2 text-left">Due date</th>
                            <th className="hidden px-3 py-2 text-left sm:table-cell">Bucket</th>
                            <th className="px-3 py-2 text-right">Balance</th>
                          </tr>
                        </thead>
                        <tbody>
                          {customer.invoices.map(function (invoice) {
                            return (
                              <tr key={invoice.id} className="border-b border-m-border/50">
                                <td className="px-3 py-2">
                                  <label className="flex items-center">
                                    <span className="sr-only">Select invoice {invoice.invoiceNum}</span>
                                    <input
                                      type="checkbox"
                                      className="h-4 w-4 accent-m-accent"
                                      checked={!!selected[invoice.id]}
                                      onChange={function () {
                                        toggleInvoice(invoice.id);
                                      }}
                                    />
                                  </label>
                                </td>
                                <td className="px-3 py-2 text-m-text">{invoice.invoiceNum}</td>
                                <td className="hidden px-3 py-2 text-m-text-muted sm:table-cell">{fmtDate(invoice.invoiceDate)}</td>
                                <td className="px-3 py-2 text-m-text-muted">{fmtDate(invoice.dueDate)}</td>
                                <td className="hidden px-3 py-2 text-m-text-muted sm:table-cell">{invoice.bucket || "—"}</td>
                                <td className="whitespace-nowrap px-3 py-2 text-right text-m-text">{compactMoney(invoice.balance)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      <LetterSendHistory refreshKey={historyRefresh} />

      <p className="mt-6 text-xs text-m-text-muted">
        Drill URL: <code className="text-m-text/80">{collectionsBucketHref(bucket)}</code>
        {source ? " · invoices from " + source : ""}
        {" · sorted by " + WORKLIST_PRIORITY_FORMULA}
        {ptpLookup.source === "coder5" ? " · brokenPtpCount live" : " · brokenPtpCount hook ×1"}
      </p>
      <CollectionCustomerDrawer
        customer={drawerCustomer}
        onClose={function () {
          setDrawerCustomer(null);
        }}
      >
        {drawerCustomer ? (
          <PromiseNotesPanel
            customerId={drawerCustomer.id}
            customerName={drawerCustomer.name}
            invoices={drawerCustomer.invoices}
          />
        ) : null}
      </CollectionCustomerDrawer>
    </div>
  );
}
