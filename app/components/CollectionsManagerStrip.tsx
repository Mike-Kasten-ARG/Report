"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { compactCount, compactMoney } from "./OpenOrderControls";
import {
  COLLECTIONS_MANAGER_STRIP_API,
  emptyManagerStrip,
  type CollectionsManagerStripPayload,
  type StripAgingBucket,
  type StripCountMetric,
} from "../lib/collections/managerStrip";
import { COLLECTIONS_LETTERS_HREF, COLLECTIONS_OVER_PROMISE_HREF, COLLECTIONS_TASK_LIST_HREF } from "../lib/collections/routes";

function moneyOrEmpty(metric: StripCountMetric, useAmount: boolean) {
  if (!metric.available) return "—";
  return useAmount ? compactMoney(metric.amount) : compactCount(metric.count);
}

function BucketCell({ bucket }: { bucket: StripAgingBucket }) {
  return (
    <Link
      href={bucket.lettersPath}
      className="min-w-[4.5rem] rounded-md px-2 py-1 hover:bg-white/[0.04]"
      title={bucket.id === "current" ? "Current / not yet due" : bucket.label + " days past due"}
    >
      <p className="text-[10px] font-medium uppercase tracking-wide text-m-text-muted">{bucket.label}</p>
      <p className="text-sm font-semibold tabular-nums text-white">{compactMoney(bucket.balance)}</p>
    </Link>
  );
}

function MetricCell({
  label,
  value,
  href,
  note,
  empty,
}: {
  label: string;
  value: string;
  href?: string;
  note?: string | null;
  empty?: boolean;
}) {
  const inner = (
    <>
      <p className="text-[10px] font-medium uppercase tracking-wide text-m-text-muted">{label}</p>
      <p className={`text-sm font-semibold tabular-nums ${empty ? "text-m-text-muted" : "text-white"}`}>{value}</p>
      {note ? <p className="mt-0.5 max-w-[12rem] truncate text-[10px] text-m-text-muted/80">{note}</p> : null}
    </>
  );
  const className = "min-w-[6.5rem] rounded-md px-2 py-1";
  if (href) {
    return (
      <Link href={href} className={`${className} hover:bg-white/[0.04]`} title={label}>
        {inner}
      </Link>
    );
  }
  return <div className={className}>{inner}</div>;
}

export default function CollectionsManagerStrip() {
  const [data, setData] = useState<CollectionsManagerStripPayload>(() => emptyManagerStrip());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch(COLLECTIONS_MANAGER_STRIP_API, { cache: "no-store" })
      .then(function (r) {
        return r.json().then(function (body) {
          return { ok: r.ok, body: body as CollectionsManagerStripPayload };
        });
      })
      .then(function (res) {
        if (cancelled) return;
        if (res.ok && res.body && res.body.aging) {
          setData(res.body);
        }
        setLoading(false);
      })
      .catch(function () {
        if (cancelled) return;
        setLoading(false);
      });
    return function () {
      cancelled = true;
    };
  }, []);

  const aging = data.aging;
  const buckets = aging.buckets || [];
  const ptpEmpty = !data.openPtp.available;
  const lettersEmpty = !data.lettersSent.available;
  const followEmpty = !data.overdueFollowUps.available;
  const exceeding = data.exceedingPromise || { available: false, count: 0, amount: 0, note: null };
  const exceedingEmpty = !exceeding.available;

  return (
    <section
      aria-label="Collections manager strip"
      className="mb-5 overflow-hidden rounded-xl border border-m-border bg-m-card/80"
    >
      <div className="flex flex-wrap items-stretch gap-2 px-3 py-2.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1 border-b border-m-border/70 pb-2 sm:border-b-0 sm:border-r sm:pb-0 sm:pr-2">
          <div className="shrink-0 px-2 py-1">
            <p className="text-[10px] font-medium uppercase tracking-wide text-m-text-muted">$ by bucket</p>
            <p className="text-sm font-semibold tabular-nums text-white">
              {aging.available ? compactMoney(aging.totalBalance) : "—"}
            </p>
          </div>
          <div className="flex min-w-0 flex-wrap items-center">
            {buckets.map(function (bucket) {
              return <BucketCell key={bucket.id} bucket={bucket} />;
            })}
          </div>
        </div>
        <MetricCell
          label="Open PTP $"
          value={moneyOrEmpty(data.openPtp, true)}
          href={COLLECTIONS_TASK_LIST_HREF + "?view=calendar"}
          note={ptpEmpty ? data.openPtp.note : data.openPtp.count ? compactCount(data.openPtp.count) + " open" : null}
          empty={ptpEmpty}
        />
        <MetricCell
          label="Print packs"
          value={moneyOrEmpty(data.lettersSent, false)}
          href={COLLECTIONS_LETTERS_HREF}
          note={lettersEmpty ? data.lettersSent.note : data.lettersSent.note}
          empty={lettersEmpty}
        />
        <MetricCell
          label="Overdue follow-ups"
          value={moneyOrEmpty(data.overdueFollowUps, false)}
          href={COLLECTIONS_TASK_LIST_HREF + "?view=calendar"}
          note={
            followEmpty
              ? data.overdueFollowUps.note
              : data.overdueFollowUps.amount
                ? compactMoney(data.overdueFollowUps.amount)
                : null
          }
          empty={followEmpty}
        />
        <MetricCell
          label="Exceeding promise"
          value={moneyOrEmpty(exceeding, false)}
          href={COLLECTIONS_OVER_PROMISE_HREF}
          note={
            exceedingEmpty
              ? exceeding.note
              : exceeding.amount
                ? compactMoney(exceeding.amount) + " excess"
                : exceeding.note
          }
          empty={exceedingEmpty}
        />
      </div>
      {loading ? <p className="sr-only">Loading collections KPIs</p> : null}
    </section>
  );
}
