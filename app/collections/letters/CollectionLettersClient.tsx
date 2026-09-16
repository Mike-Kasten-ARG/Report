"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { UiEmpty, UiError, UiLoading } from "../../components/UiStates";
import CollectionCustomerDrawer from "../../components/collections/CollectionCustomerDrawer";
import Customer360Link from "../../components/Customer360Link";
import {
  COLLECTIONS_BUCKETS,
  collectionsBucketHref,
  collectionsBucketLabel,
  parseCollectionsBucket,
  type CollectionsBucket,
} from "../../lib/collections/buckets";
import { fetchLetterCustomers, type LetterCustomer } from "../../lib/collections/invoiceShape";
import {
  customerInvoiceDetailsPending,
  isLiteInvoiceStub,
  mergeLetterCustomerSlices,
} from "../../lib/collections/letterLoad";
import {
  assignCollectionLetters,
  buildLetterActionBody,
  fetchLetterTypes,
  printCollectionLettersPdf,
  triggerPdfDownload,
  LETTER_INVOICE_MAX,
  type LetterType,
} from "../../lib/collections/letterClient";

function fmtDate(value: string | null): string {
  return value ? value.slice(0, 10) : "—";
}

function compactMoney(n: number) {
  const abs = Math.abs(n || 0);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000000) return sign + "$" + (abs / 1000000).toFixed(2) + "M";
  if (abs >= 1000) return sign + "$" + (abs / 1000).toFixed(2) + "K";
  return sign + "$" + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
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

export default function CollectionLettersClient() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname() || "/collections/letters";
  const bucket = parseCollectionsBucket(searchParams.get("bucket") || searchParams.get("aging"));

  const [customers, setCustomers] = useState<LetterCustomer[]>([]);
  const [invoiceCount, setInvoiceCount] = useState(0);
  const [balance, setBalance] = useState(0);
  const [source, setSource] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [hydrating, setHydrating] = useState(false);

  const [types, setTypes] = useState<LetterType[]>([]);
  const [typesStub, setTypesStub] = useState(false);
  const [typesNote, setTypesNote] = useState<string | null>(null);
  const [typeId, setTypeId] = useState("");

  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState("");
  const [drawerCustomer, setDrawerCustomer] = useState<LetterCustomer | null>(null);
  const [busy, setBusy] = useState<"assign" | "print" | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(
    function () {
      let cancelled = false;
      setLoading(true);
      setHydrating(false);
      setLoadError(null);
      setSelected({});

      fetchLetterTypes().then(function (letterTypes) {
        if (cancelled) return;
        setLoadError(function (current) {
          return letterTypes.status === 401 ? "Unauthorized" : current;
        });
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

      // Core-then-slices: do not Promise.all PTP/history/full AR. #126 can rank `customers`
      // (lite stubs carry worst bucket) and hydrate brokenPtp after this paint.
      fetchLetterCustomers(bucket, fetch, { mode: "core" }).then(function (core) {
        if (cancelled) return;
        setCustomers(core.customers);
        setInvoiceCount(core.invoiceCount);
        setBalance(core.balance);
        setSource(core.source);
        setLoadError(core.status === 401 ? "Unauthorized" : core.error);
        setLoading(false);
        if (core.error && !core.customers.length) {
          setHydrating(false);
          return null;
        }
        setHydrating(true);
        return fetchLetterCustomers(bucket, fetch, { mode: "slices" });
      })
        .then(function (slices) {
          if (cancelled || !slices) return;
          if (!slices.error) {
            setCustomers(function (prev) {
              return mergeLetterCustomerSlices(prev, slices.customers);
            });
            setInvoiceCount(slices.invoiceCount);
            setBalance(slices.balance);
            setSource(slices.source);
          }
          setHydrating(false);
        })
        .catch(function () {
          if (cancelled) return;
          setLoading(false);
          setHydrating(false);
        });

      return function () {
        cancelled = true;
      };
    },
    [bucket]
  );

  const filtered = useMemo(
    function () {
      const q = query.trim().toLowerCase();
      if (!q) return customers;
      return customers.filter(function (customer) {
        return (
          customer.name.toLowerCase().indexOf(q) >= 0 ||
          customer.id.toLowerCase().indexOf(q) >= 0
        );
      });
    },
    [customers, query]
  );

  const selectedIds = useMemo(
    function () {
      const ids: string[] = [];
      for (let i = 0; i < customers.length; i++) {
        const invoices = customers[i].invoices;
        for (let j = 0; j < invoices.length; j++) {
          if (isLiteInvoiceStub(invoices[j])) continue;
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

  const setBucket = useCallback(
    function (next: CollectionsBucket | null) {
      const params = new URLSearchParams(searchParams.toString());
      if (!next) params.delete("bucket");
      else params.set("bucket", next);
      params.delete("aging");
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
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
    if (customerInvoiceDetailsPending(customer)) return;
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
      <div className="mb-6">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">MCubed Collections</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">Collection letters</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
          Select open invoices by aging bucket, assign a letter type, and print the PDF pack. Homepage drills use
          <code className="mx-1 text-white/80">?bucket=0-30|30-60|60-90|90-120|120+</code>
          (omit or <code className="text-white/80">all</code> for unfiltered).
        </p>
      </div>
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <div>
          <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-m-text-muted">Aging bucket</p>
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Aging bucket">
            <button
              type="button"
              role="tab"
              aria-selected={!bucket}
              className={!bucket ? "ui-btn-primary px-3 text-xs" : "ui-btn px-3 text-xs"}
              onClick={function () {
                setBucket(null);
              }}
            >
              All
            </button>
            {COLLECTIONS_BUCKETS.map(function (value) {
              const active = bucket === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={active ? "ui-btn-primary px-3 text-xs" : "ui-btn px-3 text-xs"}
                  onClick={function () {
                    setBucket(value);
                  }}
                >
                  {value}
                </button>
              );
            })}
          </div>
        </div>
        <label className="min-w-[12rem] flex-1">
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
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="ui-card px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Bucket</p>
          <p className="mt-1 text-lg font-semibold text-white">{collectionsBucketLabel(bucket)}</p>
        </div>
        <div className="ui-card px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Customers</p>
          <p className="mt-1 text-lg font-semibold text-white">{compactCount(filtered.length)}</p>
        </div>
        <div className="ui-card px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Invoices</p>
          <p className="mt-1 text-lg font-semibold text-white">{compactCount(invoiceCount)}</p>
        </div>
        <div className="ui-card px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Open balance</p>
          <p className="mt-1 text-lg font-semibold text-white">{compactMoney(balance)}</p>
        </div>
      </div>

      <div className="ui-card mb-5 flex flex-col gap-3 p-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-end">
          <label className="sm:w-64">
            <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-m-text-muted">Letter type</span>
            <select
              className="ui-input"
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
            {selectedIds.length ? compactCount(selectedIds.length) + " selected" : "No invoices selected"}
            {selectedIds.length > LETTER_INVOICE_MAX ? " · first " + LETTER_INVOICE_MAX + " will print" : ""}
            {typesStub ? " · letter types stubbed" : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="ui-btn" disabled={!!busy || !selectedIds.length} onClick={runAssign}>
            {busy === "assign" ? "Assigning…" : "Assign letter type"}
          </button>
          <button type="button" className="ui-btn-primary" disabled={!!busy || !selectedIds.length} onClick={runPrint}>
            {busy === "print" ? "Printing…" : "Print PDF"}
          </button>
        </div>
      </div>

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

      {hydrating ? (
        <p className="mb-4 text-xs text-m-text-muted" role="status">
          Loading invoice lines…
        </p>
      ) : null}
      {loading && !customers.length ? <UiLoading label="Loading collection letters" /> : null}
      {!loading && loadError && !customers.length ? <UiError title="Collection letters" error={loadError} /> : null}
      {!loading && !loadError && !filtered.length ? (
        <UiEmpty>
          No open invoices in {collectionsBucketLabel(bucket).toLowerCase()}. Drill from Aging or pick another bucket.
        </UiEmpty>
      ) : null}

      {filtered.length ? (
        <ul className="space-y-3">
          {filtered.map(function (customer) {
            const expanded = !!open[customer.id];
            const picked = selectedOnCustomer(customer);
            const allOn = picked === customer.invoices.length && customer.invoices.length > 0;
            const detailsPending = customerInvoiceDetailsPending(customer);
            return (
              <li key={customer.id} className="ui-card overflow-hidden">
                <div className="flex items-stretch gap-2 px-3 py-3 sm:px-4">
                  <label className="flex items-center px-1">
                    <span className="sr-only">Select all invoices for {customer.name}</span>
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-m-accent"
                      checked={allOn}
                      disabled={detailsPending}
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
                      <span className="block truncate font-medium text-white">{customer.name}</span>
                      <span className="block truncate text-xs text-m-text-muted">
                        {customer.id}
                        {picked ? " · " + picked + " selected" : ""}
                      </span>
                    </span>
                    <span className="hidden text-right text-xs text-m-text-muted sm:block">
                      {compactCount(customer.invoiceCount)} inv
                      <span className="mt-0.5 block text-sm text-white">{compactMoney(customer.balance)}</span>
                    </span>
                  </button>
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
                    onClick={function () {
                      setDrawerCustomer(customer);
                    }}
                  >
                    Customer
                  </button>
                </div>
                {expanded ? (
                  <div className="border-t border-m-border/70">
                    {detailsPending ? (
                      <p className="px-4 py-3 text-sm text-m-text-muted">Loading invoices…</p>
                    ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[36rem] text-sm">
                        <thead>
                          <tr className="border-b border-m-border">
                            <th className="w-10 px-3 py-2" />
                            <th className="px-3 py-2 text-left">Invoice</th>
                            <th className="px-3 py-2 text-left">Invoice date</th>
                            <th className="px-3 py-2 text-left">Due date</th>
                            <th className="px-3 py-2 text-left">Bucket</th>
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
                                <td className="px-3 py-2 text-white">{invoice.invoiceNum}</td>
                                <td className="px-3 py-2 text-m-text-muted">{fmtDate(invoice.invoiceDate)}</td>
                                <td className="px-3 py-2 text-m-text-muted">{fmtDate(invoice.dueDate)}</td>
                                <td className="px-3 py-2 text-m-text-muted">{invoice.bucket || "—"}</td>
                                <td className="px-3 py-2 text-right text-white">{compactMoney(invoice.balance)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      <p className="mt-6 text-xs text-m-text-muted">
        Drill URL: <code className="text-white/80">{collectionsBucketHref(bucket)}</code>
        {source ? " · invoices from " + source : ""}
        {hydrating ? " · hydrating invoice lines" : ""}
      </p>
      <CollectionCustomerDrawer
        customer={drawerCustomer}
        onClose={function () {
          setDrawerCustomer(null);
        }}
      />
    </div>
  );
}
