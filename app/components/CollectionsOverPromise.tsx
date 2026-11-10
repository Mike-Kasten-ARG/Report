"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Customer360Link from "./Customer360Link";
import KPICard from "./KPICard";
import { compactCount, compactMoney } from "./OpenOrderControls";
import { UiEmpty, UiError, UiLoading } from "./UiStates";
import {
  OVER_PROMISE_API,
  type ExceedingPromiseCustomer,
  type OverPromiseRow,
  type OverPromiseSummary,
} from "../lib/collections/overPromise";
import { formatDate } from "../lib/format/display";

type OverPromiseResponse = {
  customers?: ExceedingPromiseCustomer[];
  rows?: OverPromiseRow[];
  summary?: OverPromiseSummary;
  source?: string;
  error?: string;
};

function fmtMoney(n: number) {
  const abs = Math.abs(n || 0);
  const sign = n < 0 ? "-" : "";
  return (
    sign +
    "$" +
    abs.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  );
}

function fmtDate(value: string | null | undefined) {
  return formatDate(value);
}

function invoiceListLabel(row: ExceedingPromiseCustomer) {
  const invoices = Array.isArray(row.invoices) ? row.invoices : [];
  if (!invoices.length) return "—";
  const names = [];
  for (let i = 0; i < invoices.length && names.length < 2; i++) {
    names.push(invoices[i].invoiceNum);
  }
  if (invoices.length > 2) return names.join(", ") + " +" + (invoices.length - 2);
  return names.join(", ");
}

const EMPTY_SUMMARY: OverPromiseSummary = {
  invoiceCount: 0,
  customerCount: 0,
  openAmount: 0,
  promisedAmount: 0,
  deltaAmount: 0,
  excessAmount: 0,
  brokenCount: 0,
  overPromiseCount: 0,
};

export default function CollectionsOverPromise() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const q = searchParams.get("q") || "";
  const [draftQ, setDraftQ] = useState(q);
  const [data, setData] = useState<OverPromiseResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string>("");

  useEffect(() => {
    setDraftQ(q);
  }, [q]);

  const setParam = useCallback(
    function (key: string, value: string) {
      const params = new URLSearchParams(searchParams.toString());
      if (!value) params.delete(key);
      else params.set(key, value);
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const suffix = q ? "?q=" + encodeURIComponent(q) : "";
    fetch(OVER_PROMISE_API + suffix, { cache: "no-store" })
      .then(function (r) {
        return r.json().then(function (body) {
          return { ok: r.ok, body: body as OverPromiseResponse };
        });
      })
      .then(function (res) {
        if (cancelled) return;
        if (!res.ok || res.body?.error) {
          setError(String(res.body?.error || "Failed to load invoices exceeding promise"));
          setData(res.body || null);
        } else {
          setData(res.body);
        }
        setLoading(false);
      })
      .catch(function (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load invoices exceeding promise");
        setLoading(false);
      });
    return function () {
      cancelled = true;
    };
  }, [q]);

  if (loading && !data) {
    return <UiLoading label="Loading invoices exceeding promise" />;
  }

  if (error && !data?.customers && !data?.rows) {
    return <UiError title="Invoices exceeding promise" error={error} />;
  }

  const customers = Array.isArray(data?.customers) ? data.customers : [];
  const summary = data?.summary || EMPTY_SUMMARY;
  const excess = summary.excessAmount != null ? summary.excessAmount : summary.deltaAmount;

  return (
    <div>
      <div className="mb-6">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Ask Mike Collections</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">Invoices exceeding promise</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
          Customers whose open AR is greater than their non-kept promise-to-pay. Excess = open $ − promised $.
          Promised $ sums open or broken (not kept/cancelled) rows in <code className="text-white/80">collection_promises</code>.
          Open $ is the same aging book as Homepage. Expand a customer to see invoices.
        </p>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KPICard
          title="Invoices exceeding promise"
          value={compactCount(summary.invoiceCount)}
          subtitle="Open invoices on customers over PTP"
        />
        <KPICard title="Customers" value={compactCount(summary.customerCount)} subtitle="Open AR exceeds promised $" />
        <KPICard title="Open $" value={compactMoney(summary.openAmount)} subtitle="Remaining AR on this list" />
        <KPICard title="Promised $" value={compactMoney(summary.promisedAmount)} subtitle="Non-kept PTP for these customers" />
        <KPICard
          title="Excess"
          value={compactMoney(excess)}
          subtitle="Open − promised"
          valueClassName={excess > 0 ? "text-amber-200" : "text-white"}
        />
      </div>

      <form
        className="mb-6 flex flex-wrap items-end gap-3"
        onSubmit={function (event) {
          event.preventDefault();
          setParam("q", draftQ.trim());
        }}
      >
        <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
          Customer or invoice
          <input
            value={draftQ}
            onChange={function (event) {
              setDraftQ(event.target.value);
            }}
            className="ui-input"
            placeholder="Search customer name, #, or invoice"
          />
        </label>
        <button type="submit" className="ui-btn-primary">
          Search
        </button>
      </form>

      {error ? (
        <div className="ui-error mb-4" role="alert">
          <p className="text-sm text-red-200/90">{error}</p>
        </div>
      ) : null}

      {loading ? <p className="mb-3 text-xs text-m-text-muted">Refreshing…</p> : null}

      {!customers.length ? (
        <UiEmpty>
          No invoices exceeding promise right now. A customer appears when they have an open or broken
          promise-to-pay and remaining open AR is greater than that promised amount.
        </UiEmpty>
      ) : (
        <div className="ui-card overflow-hidden">
          <div className="overflow-x-auto table-scroll">
            <table className="w-full min-w-[72rem] text-sm">
              <thead>
                <tr className="border-b border-m-border bg-m-card">
                  <th className="px-4 py-3 text-left text-m-text-muted">Customer</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Invoice(s)</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Promise $</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Open $</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Excess</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Follow-up</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Links</th>
                </tr>
              </thead>
              <tbody>
                {customers.map(function (row) {
                  const expanded = openId === row.customerId;
                  return (
                    <CustomerRows
                      key={row.customerId}
                      row={row}
                      expanded={expanded}
                      onToggle={function () {
                        setOpenId(expanded ? "" : row.customerId);
                      }}
                    />
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function CustomerRows({
  row,
  expanded,
  onToggle,
}: {
  row: ExceedingPromiseCustomer;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <tr className="border-b border-m-border/50 hover:bg-white/[0.03]">
        <td className="px-4 py-3 text-white">
          <button
            type="button"
            className="mr-2 text-m-accent"
            onClick={onToggle}
            aria-expanded={expanded}
            aria-label={expanded ? "Collapse invoices for " + row.customerName : "Show invoices for " + row.customerName}
          >
            {expanded ? "▾" : "▸"}
          </button>
          <Customer360Link customerId={row.customerId} customerKey={row.customerId}>
            {row.customerName}
          </Customer360Link>
          <span className="block pl-6 text-xs text-m-text-muted">{row.customerId}</span>
        </td>
        <td className="px-4 py-3 text-white/90">
          <button type="button" className="text-left hover:underline underline-offset-2" onClick={onToggle}>
            {invoiceListLabel(row)}
          </button>
          <span className="block text-xs text-m-text-muted">{compactCount(row.invoiceCount)} open</span>
        </td>
        <td className="px-4 py-3 whitespace-nowrap text-white/90">{fmtMoney(row.promisedAmount)}</td>
        <td className="px-4 py-3 whitespace-nowrap text-white/90">{fmtMoney(row.openAmount)}</td>
        <td className="px-4 py-3 whitespace-nowrap tabular-nums text-amber-200">{fmtMoney(row.excess)}</td>
        <td className="px-4 py-3 whitespace-nowrap text-white/90">
          {fmtDate(row.followUpAt)}
          {row.broken ? <span className="mt-1 block text-xs text-red-200">Broken PTP</span> : null}
        </td>
        <td className="px-4 py-3 whitespace-nowrap">
          <Link
            href={row.lettersHref}
            className="text-sm font-medium text-m-accent hover:underline underline-offset-2"
          >
            Letters
          </Link>
        </td>
      </tr>
      {expanded
        ? row.invoices.map(function (invoice) {
            return (
              <tr key={row.customerId + ":" + invoice.invoiceId} className="border-b border-m-border/30 bg-white/[0.02]">
                <td className="px-4 py-2 pl-10 text-xs text-m-text-muted">Invoice</td>
                <td className="px-4 py-2 text-white">
                  <span className="font-medium">{invoice.invoiceNum}</span>
                  {invoice.bucket ? <span className="ml-2 text-xs text-m-text-muted">{invoice.bucket}</span> : null}
                </td>
                <td className="px-4 py-2 whitespace-nowrap text-white/80">{fmtMoney(invoice.promisedAmount)}</td>
                <td className="px-4 py-2 whitespace-nowrap text-white/80">{fmtMoney(invoice.openAmount)}</td>
                <td className="px-4 py-2 whitespace-nowrap tabular-nums text-amber-100/90">{fmtMoney(invoice.excess)}</td>
                <td className="px-4 py-2 whitespace-nowrap text-white/80">{fmtDate(invoice.followUpAt || row.followUpAt)}</td>
                <td className="px-4 py-2 text-xs text-m-text-muted">{invoice.status}</td>
              </tr>
            );
          })
        : null}
    </>
  );
}
