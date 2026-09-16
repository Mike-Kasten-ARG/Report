"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { compactCount, compactMoney } from "./OpenOrderControls";
import { UiEmpty, UiError, UiLoading } from "./UiStates";
import {
  COLLECTIONS_AGING_BUCKETS,
  lettersHrefForBucket,
  type AgingCustomersResponse,
  type CollectionsAgingBucketId,
} from "../lib/collections/aging";

export default function CollectionsAgingDrill() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const bucket = searchParams.get("bucket") || "";
  const q = searchParams.get("q") || "";
  const [draftQ, setDraftQ] = useState(q);
  const [data, setData] = useState<AgingCustomersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraftQ(q);
  }, [q]);

  const setParam = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (!value || value === "all") params.delete(key);
      else params.set(key, value);
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  const suffix = useMemo(() => {
    const params = new URLSearchParams();
    if (bucket && bucket !== "all") params.set("bucket", bucket);
    if (q) params.set("q", q);
    params.set("includeInvoices", "1");
    const qs = params.toString();
    return qs ? "?" + qs : "?includeInvoices=1";
  }, [bucket, q]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch("/api/collections/aging/customers" + suffix)
      .then(function (r) {
        return r.json().then(function (body) {
          return { ok: r.ok, body: body as AgingCustomersResponse & { error?: string } };
        });
      })
      .then(function (res) {
        if (cancelled) return;
        if (!res.ok || res.body?.error) {
          setError(String(res.body?.error || "Failed to load aging customers"));
          setData(res.body || null);
        } else {
          setData(res.body);
        }
        setLoading(false);
      })
      .catch(function (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load aging customers");
        setLoading(false);
      });
    return function () {
      cancelled = true;
    };
  }, [suffix]);

  if (loading && !data) {
    return <UiLoading label="Loading aging customers" />;
  }
  if (error && !data?.customers) {
    return <UiError title="Aging drill" error={error} />;
  }

  const customers = Array.isArray(data?.customers) ? data.customers : [];
  const lettersHref =
    bucket && COLLECTIONS_AGING_BUCKETS.indexOf(bucket as CollectionsAgingBucketId) >= 0
      ? lettersHrefForBucket(bucket as CollectionsAgingBucketId)
      : "/collections/letters";

  return (
    <div className="mt-8">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-white">Customers in this bucket</h3>
          <p className="mt-1 text-sm text-m-text-muted">
            {compactCount(data?.customerCount || 0)} customers · {compactMoney(data?.openAmount || 0)} open
            {data?.bucket ? " · " + data.bucket : " · all buckets"}
          </p>
        </div>
        <Link href={lettersHref} className="ui-btn-primary">
          Open in Letters
        </Link>
      </div>

      <form
        className="mb-4 flex flex-wrap items-end gap-3"
        onSubmit={function (event) {
          event.preventDefault();
          setParam("q", draftQ.trim());
        }}
      >
        <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
          Customer
          <input
            value={draftQ}
            onChange={function (event) {
              setDraftQ(event.target.value);
            }}
            className="ui-input"
            placeholder="Search customer number or name"
          />
        </label>
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
          Bucket
          <select
            value={bucket || "all"}
            onChange={function (event) {
              setParam("bucket", event.target.value);
            }}
            className="min-h-11 rounded-lg border border-m-border bg-m-dark px-3 py-2 text-sm text-m-text focus:border-m-accent focus:outline-none focus:ring-2 focus:ring-m-accent/25"
          >
            <option value="all">All buckets</option>
            {COLLECTIONS_AGING_BUCKETS.map(function (id) {
              return (
                <option key={id} value={id}>
                  {id}
                </option>
              );
            })}
          </select>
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

      {!customers.length ? (
        <UiEmpty>No customers in this aging bucket.</UiEmpty>
      ) : (
        <div className="ui-card overflow-hidden">
          <div className="overflow-x-auto table-scroll">
            <table className="w-full min-w-[48rem] text-sm">
              <thead>
                <tr className="border-b border-m-border bg-m-card">
                  <th className="px-4 py-3 text-left text-m-text-muted">Customer</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Bucket $</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Total open</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Invoices</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Max days past due</th>
                  <th className="px-4 py-3 text-left text-m-text-muted">Oldest bucket</th>
                </tr>
              </thead>
              <tbody>
                {customers.map(function (row) {
                  return (
                    <tr key={row.custNum} className="border-b border-m-border/50 hover:bg-white/[0.03]">
                      <td className="px-4 py-3 text-white">
                        <span className="block font-medium">{row.customer}</span>
                        <span className="block text-xs text-m-text-muted">
                          {row.custNum}
                          {row.branch ? " · " + row.branch : ""}
                          {row.salesman ? " · " + row.salesman : ""}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-white/90">{compactMoney(row.openAmount)}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-white/90">{compactMoney(row.totalOpenAmount)}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-white/90">{compactCount(row.invoiceCount)}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-white/90">{row.maxDaysPastDue || "—"}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-white/90">{row.oldestBucket}</td>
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
