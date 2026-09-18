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
  overPromiseReasonLabel,
  type OverPromiseRow,
  type OverPromiseSummary,
} from "../lib/collections/overPromise";

type OverPromiseResponse = {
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

function fmtDate(value: string | null) {
  if (!value) return "—";
  return String(value).slice(0, 10);
}

function ReasonBadge({ row }: { row: OverPromiseRow }) {
  const tone = row.broken
    ? "border-red-400/40 bg-red-950/40 text-red-200"
    : "border-amber-400/40 bg-amber-950/30 text-amber-100";
  return (
    <span className={`inline-flex min-h-7 items-center rounded-full border px-2 text-xs font-medium ${tone}`}>
      {overPromiseReasonLabel(row.reason)}
    </span>
  );
}

const EMPTY_SUMMARY: OverPromiseSummary = {
  invoiceCount: 0,
  customerCount: 0,
  openAmount: 0,
  promisedAmount: 0,
  deltaAmount: 0,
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
          setError(String(res.body?.error || "Failed to load over-promise worklist"));
          setData(res.body || null);
        } else {
          setData(res.body);
        }
        setLoading(false);
      })
      .catch(function (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load over-promise worklist");
        setLoading(false);
      });
    return function () {
      cancelled = true;
    };
  }, [q]);

  if (loading && !data) {
    return <UiLoading label="Loading over-promise worklist" />;
  }

  if (error && !data?.rows) {
    return <UiError title="Over-promise worklist" error={error} />;
  }

  const rows = Array.isArray(data?.rows) ? data.rows : [];
  const summary = data?.summary || EMPTY_SUMMARY;

  return (
    <div>
      <div className="mb-6">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Ask Mike Collections</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">Over-promise worklist</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
          Invoices whose open AR exceeds related promise-to-pay, plus broken PTPs still carrying open dollars.
          Promised $ is the sum of open or broken (non-kept) promises whose <code className="text-white/80">invoiceIds</code>{" "}
          include that invoice. Customer 360 and Letters use the same deep-links as Task List.
        </p>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KPICard title="Over-promise invoices" value={compactCount(summary.invoiceCount)} subtitle="Open $ exceeds promised $ or broken PTP" />
        <KPICard title="Open $" value={compactMoney(summary.openAmount)} subtitle="Remaining AR on this list" />
        <KPICard title="Promised $" value={compactMoney(summary.promisedAmount)} subtitle="Non-kept PTP covering these invoices" />
        <KPICard
          title="Delta"
          value={compactMoney(summary.deltaAmount)}
          subtitle="Open − promised"
          valueClassName={summary.deltaAmount > 0 ? "text-amber-200" : "text-white"}
        />
        <KPICard title="Broken PTP" value={compactCount(summary.brokenCount)} subtitle="Invoices on a broken promise" />
      </div>

      <form
        className="mb-6 flex flex-wrap items-end gap-3"
        onSubmit={function (event) {
          event.preventDefault();
          setParam("q", draftQ.trim());
        }}
      >
        <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
          Invoice or customer
          <input
            value={draftQ}
            onChange={function (event) {
              setDraftQ(event.target.value);
            }}
            className="ui-input"
            placeholder="Search invoice, customer name, or #"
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

      {!rows.length ? (
        <UiEmpty>
          No over-promise invoices right now. Rows appear when an open invoice is listed on a promise-to-pay
          and remaining AR is greater than that promised amount, or the related PTP is broken.
        </UiEmpty>
      ) : (
        <div className="ui-card overflow-hidden">
          <div className="overflow-x-auto table-scroll">
            <table className="w-full min-w-[64rem] text-sm">
              <thead>
                <tr className="border-b border-m-border bg-m-card">
                  <th className="px-4 py-3 text-left text-m-text-muted">Invoice</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Customer</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Promised $</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Open $</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Delta</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Due / status</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Links</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(function (row) {
                  return (
                    <tr key={row.invoiceId} className="border-b border-m-border/50 hover:bg-white/[0.03]">
                      <td className="px-4 py-3 text-white">
                        <span className="font-medium">{row.invoiceNum}</span>
                        {row.bucket ? (
                          <span className="block text-xs text-m-text-muted">{row.bucket}</span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-white">
                        <Customer360Link customerId={row.customerId} customerKey={row.customerId}>
                          {row.customerName}
                        </Customer360Link>
                        <span className="block text-xs text-m-text-muted">{row.customerId}</span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-white/90">{fmtMoney(row.promisedAmount)}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-white/90">{fmtMoney(row.openAmount)}</td>
                      <td
                        className={`px-4 py-3 whitespace-nowrap tabular-nums ${
                          row.delta > 0 ? "text-amber-200" : "text-white/90"
                        }`}
                      >
                        {fmtMoney(row.delta)}
                      </td>
                      <td className="px-4 py-3">
                        <span className="block whitespace-nowrap text-white/90">{fmtDate(row.dueDate)}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="text-xs text-m-text-muted">{row.status}</span>
                          <ReasonBadge row={row} />
                        </span>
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
