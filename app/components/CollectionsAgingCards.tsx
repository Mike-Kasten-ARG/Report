"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { compactCount, compactMoney } from "./OpenOrderControls";
import { UiEmpty, UiError, UiLoading } from "./UiStates";
import { agingLettersPath, parseAgingBucketParam, type CollectionsAgingBucketId } from "../lib/collections/aging";
import { collectionsLettersHref } from "../lib/collections/routes";
import ProductExclusionNote from "./ProductExclusionNote";
import { formatDate } from "../lib/format/display";

type AgingCardsProps = {
  asPage?: boolean;
};

type CardRow = {
  id: string;
  label?: string;
  customerCount?: number;
  openAmount?: number;
  balance?: number;
  currency?: string;
  href?: string;
  lettersPath?: string;
};

type AgingResponse = {
  buckets?: CardRow[];
  totals?: { customerCount?: number; invoiceCount?: number; openAmount?: number; balance?: number };
  asOf?: string;
  error?: string;
  excludedTenants?: Array<{ name?: string; tag?: string; productLabel?: string; note?: string }>;
};

function cardHref(card: CardRow) {
  const fromApi = String(card.lettersPath || card.href || "").trim();
  if (fromApi) return fromApi;
  const id = parseAgingBucketParam(card.id);
  if (id) return agingLettersPath(id);
  return collectionsLettersHref(card.id);
}

function cardAmount(card: CardRow) {
  if (card.openAmount != null && Number.isFinite(Number(card.openAmount))) return Number(card.openAmount);
  return Number(card.balance) || 0;
}

export default function CollectionsAgingCards({ asPage = false }: AgingCardsProps) {
  const [data, setData] = useState<AgingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch("/api/collections/aging")
      .then(function (r) {
        return r.json().then(function (body) {
          return { ok: r.ok, body: body as AgingResponse };
        });
      })
      .then(function (res) {
        if (cancelled) return;
        if (!res.ok) {
          setError(String(res.body?.error || "Failed to load aging"));
        } else if (res.body?.error && !Array.isArray(res.body.buckets)) {
          setError(String(res.body.error));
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
  const totalInvoices = Number(totals.invoiceCount) || 0;
  const totalOpen = Number(totals.openAmount != null ? totals.openAmount : totals.balance) || 0;

  return (
    <section aria-label="AR aging buckets">
      <div className="mb-6">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Ask Mike Collections</p>
        <TitleTag className="mt-2 text-2xl font-semibold tracking-tight text-white">Aging Dashboard</TitleTag>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
          Open AR by days past due on the full eligible book (balance &gt; 0). Letters and Task List use this
          same invoice population. Click a bucket to open Letters with{" "}
          <code className="text-white/80">?bucket=current</code> through <code className="text-white/80">120+</code>
          {data?.asOf ? " · as of " + formatDate(data.asOf) : ""}.
        </p>
        <ProductExclusionNote exclusions={data?.excludedTenants} className="mt-2 text-[11px] leading-snug text-m-text-muted" />
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-m-border bg-m-card p-4 sm:p-5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-m-text-muted">Customers</p>
          <p className="mt-1 text-2xl font-semibold text-white">{compactCount(totalCustomers)}</p>
        </div>
        <div className="rounded-xl border border-m-border bg-m-card p-4 sm:p-5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-m-text-muted">Invoices</p>
          <p className="mt-1 text-2xl font-semibold text-white">{compactCount(totalInvoices)}</p>
        </div>
        <div className="rounded-xl border border-m-border bg-m-card p-4 sm:p-5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-m-text-muted">Open AR</p>
          <p className="mt-1 text-2xl font-semibold text-white">{compactMoney(totalOpen)}</p>
        </div>
      </div>

      {!buckets.length ? (
        <UiEmpty>No open AR aging to show.</UiEmpty>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {buckets.map(function (card) {
            return <AgingCard key={card.id} card={card} />;
          })}
        </div>
      )}
    </section>
  );
}

function AgingCard({ card }: { card: CardRow }) {
  const href = cardHref(card);
  const openAmount = cardAmount(card);
  const id = (parseAgingBucketParam(card.id) || card.id) as CollectionsAgingBucketId | string;
  const current = id === "current";
  return (
    <Link
      href={href}
      className="group block rounded-xl border border-m-border bg-m-card p-4 transition-colors hover:border-m-accent/50 sm:p-5"
    >
      <p className="text-[11px] font-medium uppercase tracking-wider text-m-text-muted">
        {current ? "Not yet due" : "Days past due"}
      </p>
      <p className="mt-1 text-2xl font-semibold tracking-tight text-white">{card.label || card.id}</p>
      <p className="mt-3 text-xl font-semibold text-white">{compactMoney(openAmount)}</p>
      <p className="mt-1 text-xs text-m-text-muted">{compactCount(Number(card.customerCount) || 0)} customers</p>
      <p className="mt-3 text-[11px] text-m-text-muted/80 group-hover:text-m-accent">
        Open Letters · bucket={id}
      </p>
    </Link>
  );
}
