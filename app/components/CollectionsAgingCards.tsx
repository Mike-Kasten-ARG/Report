"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { compactCount, compactMoney } from "./OpenOrderControls";
import { UiEmpty, UiError, UiLoading } from "./UiStates";
import {
  COLLECTIONS_AGING_BUCKETS,
  lettersHrefForBucket,
  type CollectionsAgingBucketId,
  type HomepageAgingBucket,
} from "../lib/collections/aging";

type AgingCardsProps = {
  asPage?: boolean;
};

type BucketsResponse = {
  buckets?: HomepageAgingBucket[];
  totals?: { customerCount?: number; openAmount?: number; invoiceCount?: number };
  asOf?: string;
  error?: string;
};

function asBucketId(value: string): CollectionsAgingBucketId | null {
  for (let i = 0; i < COLLECTIONS_AGING_BUCKETS.length; i++) {
    if (COLLECTIONS_AGING_BUCKETS[i] === value) return COLLECTIONS_AGING_BUCKETS[i];
  }
  return null;
}

function cardHref(card: HomepageAgingBucket & { href?: string; lettersPath?: string }) {
  const fromApi = String(card.lettersPath || card.href || "").trim();
  if (fromApi) return fromApi;
  const id = asBucketId(card.id);
  return id ? lettersHrefForBucket(id) : "/collections/letters?bucket=" + encodeURIComponent(card.id);
}

function cardAmount(card: HomepageAgingBucket & { balance?: number }) {
  if (card.openAmount != null && Number.isFinite(Number(card.openAmount))) return Number(card.openAmount);
  return Number(card.balance) || 0;
}

export default function CollectionsAgingCards({ asPage = false }: AgingCardsProps) {
  const [data, setData] = useState<BucketsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch("/api/collections/aging/buckets")
      .then(function (r) {
        return r.json().then(function (body) {
          return { ok: r.ok, body: body as BucketsResponse };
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
    return <UiError title="Aging Dashboard" error={error} />;
  }

  const buckets = Array.isArray(data?.buckets) ? data.buckets : [];
  const totals = data?.totals || {};
  const TitleTag = asPage ? "h1" : "h2";
  const totalCustomers = Number(totals.customerCount) || 0;
  const totalOpen = Number(totals.openAmount) || 0;

  return (
    <section aria-label="AR aging buckets">
      <div className="mb-6">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">MCubed Collections</p>
        <TitleTag className="mt-2 text-2xl font-semibold tracking-tight text-white">Aging Dashboard</TitleTag>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
          Open AR by days past due. Click a bucket to open Letters with{" "}
          <code className="text-white/80">?bucket=0-30</code> through <code className="text-white/80">120+</code>
          {data?.asOf ? " · as of " + data.asOf : ""}.
        </p>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-m-border bg-m-card p-4 sm:p-5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-m-text-muted">Customers</p>
          <p className="mt-1 text-2xl font-semibold text-white">{compactCount(totalCustomers)}</p>
        </div>
        <div className="rounded-xl border border-m-border bg-m-card p-4 sm:p-5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-m-text-muted">Open AR</p>
          <p className="mt-1 text-2xl font-semibold text-white">{compactMoney(totalOpen)}</p>
        </div>
      </div>

      {!buckets.length ? (
        <UiEmpty>No open AR aging to show.</UiEmpty>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {buckets.map(function (card) {
            return <AgingCard key={card.id} card={card} />;
          })}
        </div>
      )}
    </section>
  );
}

function AgingCard({ card }: { card: HomepageAgingBucket & { href?: string; lettersPath?: string; balance?: number } }) {
  const href = cardHref(card);
  const openAmount = cardAmount(card);
  return (
    <Link
      href={href}
      className="group block rounded-xl border border-m-border bg-m-card p-4 transition-colors hover:border-m-accent/50 sm:p-5"
    >
      <p className="text-[11px] font-medium uppercase tracking-wider text-m-text-muted">Days past due</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight text-white">{card.label || card.id}</p>
      <p className="mt-3 text-xl font-semibold text-white">{compactMoney(openAmount)}</p>
      <p className="mt-1 text-xs text-m-text-muted">{compactCount(card.customerCount)} customers</p>
      <p className="mt-3 text-[11px] text-m-text-muted/80 group-hover:text-m-accent">
        Open Letters · bucket={card.id}
      </p>
    </Link>
  );
}
