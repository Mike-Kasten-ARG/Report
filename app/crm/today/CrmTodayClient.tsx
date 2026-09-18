"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import CrmEmptyState from "../../components/crm/CrmEmptyState";
import { UiError, UiLoading } from "../../components/UiStates";
import { CRM_ACCOUNTS_HREF, CRM_OPPORTUNITIES_HREF } from "../../lib/crm/nav";
import type { SalesTodayItem } from "../../lib/crm/salesWorkflow";

function entityLabel(type: string) {
  if (type === "opportunity") return "Opportunity";
  if (type === "contact") return "Contact";
  return "Account";
}

function TodayList({ title, items, empty }: { title: string; items: SalesTodayItem[]; empty: string }) {
  return (
    <section className="mt-8">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-m-text-muted">{title}</h2>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-m-text-muted">{empty}</p>
      ) : (
        <ul className="mt-3 divide-y divide-m-border overflow-hidden rounded-xl border border-m-border">
          {items.map(function (row) {
            return (
              <li key={row.id} className="bg-m-card/40 px-4 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <Link href={row.href} className="text-sm font-medium text-white hover:text-m-accent hover:underline">
                    {row.name || row.entityId}
                  </Link>
                  <p className="text-xs text-m-text-muted">{row.date}</p>
                </div>
                <p className="mt-1 text-xs uppercase tracking-wide text-m-accent">
                  {entityLabel(row.entityType)}
                  {row.nextAction ? " · " + row.nextAction : ""}
                </p>
                {row.body ? <p className="mt-2 text-sm text-m-text">{row.body}</p> : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default function CrmTodayClient() {
  const [items, setItems] = useState<SalesTodayItem[]>([]);
  const [overdue, setOverdue] = useState<SalesTodayItem[]>([]);
  const [date, setDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(function () {
    let cancelled = false;
    fetch("/api/crm/today", { cache: "no-store" })
      .then(async function (res) {
        const data = await res.json().catch(function () {
          return {};
        });
        if (cancelled) return;
        if (!res.ok) {
          setError(String(data.error || "Failed to load today"));
          setLoading(false);
          return;
        }
        setDate(String(data.date || ""));
        setItems(Array.isArray(data.items) ? data.items : []);
        setOverdue(Array.isArray(data.overdue) ? data.overdue : []);
        setLoading(false);
      })
      .catch(function () {
        if (cancelled) return;
        setError("Failed to load today");
        setLoading(false);
      });
    return function () {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return <UiLoading label="Loading today" />;
  }
  if (error) {
    return <UiError title="Today" error={error} />;
  }
  if (items.length === 0 && overdue.length === 0) {
    return (
      <CrmEmptyState
        title="Nothing due today"
        body="Log a call, email, or note with a follow-up date on an account or opportunity."
        action={
          <>
            <Link href={CRM_ACCOUNTS_HREF} className="ui-btn-primary px-4">
              Accounts
            </Link>
            <Link href={CRM_OPPORTUNITIES_HREF} className="ui-btn px-4">
              Opportunities
            </Link>
          </>
        }
      />
    );
  }

  return (
    <div>
      {date ? <p className="text-sm text-m-text-muted">Due {date}</p> : null}
      <TodayList title="Due today" items={items} empty="No follow-ups due today." />
      <TodayList title="Overdue" items={overdue} empty="Nothing overdue." />
    </div>
  );
}
