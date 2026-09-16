"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { compactCount, compactMoney } from "./OpenOrderControls";
import { UiEmpty, UiError, UiLoading } from "./UiStates";
import type { AgingBucketCard, AgingSummaryResponse } from "../lib/collections/aging";

type AgingCardsProps = {
  /** Override card click target. Defaults to in-app aging drill. */
  hrefKey?: "drillHref" | "href";
};

export default function CollectionsAgingCards({ hrefKey = "drillHref" }: AgingCardsProps) {
  const [data, setData] = useState<AgingSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch("/api/collections/aging")
      .then(function (r) {
        return r.json().then(function (body) {
          return { ok: r.ok, body: body as AgingSummaryResponse & { error?: string } };
        });
      })
      .then(function (res) {
        if (cancelled) return;
        if (!res.ok || res.body?.error) {
          setError(String(res.body?.error || "Failed to load aging"));
        } else {
          setData(res.body);
        }
        setLoading(false);
      })
      .catch(function (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load aging");
        setLoading(false);
      });
    return function () {
      cancelled = true;
    };
  }, []);

  if (loading && !data) {
    return <UiLoading label="Loading AR aging" />;
  }
  if (error && !data) {
    return <UiError title="Aging" error={error} />;
  }

  const buckets = Array.isArray(data?.buckets) ? data.buckets : [];
  const totals = data?.totals || { customerCount: 0, openAmount: 0, invoiceCount: 0 };

  return (
    <section aria-label="AR aging buckets">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Aging</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-white">Open AR by days past due</h2>
          <p className="mt-1 max-w-2xl text-sm text-m-text-muted">
            {data?.note || "Customer count and open $ per bucket. Click a card to drill."}
            {data?.asOf ? " As of " + data.asOf + "." : ""}
          </p>
        </div>
        <p className="text-sm text-m-text-muted">
          {compactCount(totals.customerCount)} customers · {compactMoney(totals.openAmount)} open
        </p>
      </div>
      {!buckets.length ? (
        <UiEmpty>No open AR aging to show.</UiEmpty>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {buckets.map(function (card) {
            return <AgingCard key={card.id} card={card} href={card[hrefKey] || card.drillHref} />;
          })}
        </div>
      )}
    </section>
  );
}

function AgingCard({ card, href }: { card: AgingBucketCard; href: string }) {
  return (
    <Link
      href={href}
      className="group block rounded-xl border border-m-border bg-m-card p-4 transition-colors hover:border-m-accent/50 sm:p-5"
    >
      <p className="text-[11px] font-medium uppercase tracking-wider text-m-text-muted">Days past due</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight text-white">{card.label}</p>
      <p className="mt-3 text-xl font-semibold text-white">{compactMoney(card.openAmount)}</p>
      <p className="mt-1 text-xs text-m-text-muted">
        {compactCount(card.customerCount)} customers · {compactCount(card.invoiceCount)} invoices
      </p>
      <p className="mt-3 text-[11px] text-m-text-muted/80 group-hover:text-m-accent">Drill this bucket</p>
    </Link>
  );
}
