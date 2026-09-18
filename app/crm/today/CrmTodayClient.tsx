"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import CrmEmptyState from "../../components/crm/CrmEmptyState";
import { UiError, UiLoading } from "../../components/UiStates";
import { CRM_TODAY_API, todayEmptyCopy, type CrmTodayItem } from "../../lib/crm/activitiesMvpModel";
import { CRM_ACCOUNTS_HREF, CRM_OPPORTUNITIES_HREF } from "../../lib/crm/nav";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function fmtDay(value: string) {
  const raw = String(value || "");
  if (!raw) return "—";
  return raw.slice(0, 10);
}

export default function CrmTodayClient() {
  const [rows, setRows] = useState<CrmTodayItem[]>([]);
  const [asOf, setAsOf] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(function () {
    let cancelled = false;
    setLoading(true);
    setError("");
    fetch(CRM_TODAY_API, { cache: "no-store" })
      .then(function (res) {
        return res.json().then(function (body) {
          return { ok: res.ok, body: asRecord(body) || {} };
        });
      })
      .then(function (data) {
        if (cancelled) return;
        const list = Array.isArray(data.body.followUps) ? (data.body.followUps as CrmTodayItem[]) : [];
        setRows(list);
        setAsOf(String(data.body.asOf || ""));
        setError(data.ok ? "" : String(data.body.error || "Failed to load follow-ups"));
        setLoading(false);
      })
      .catch(function () {
        if (cancelled) return;
        setError("Failed to load follow-ups");
        setLoading(false);
      });
    return function () {
      cancelled = true;
    };
  }, []);

  const empty = todayEmptyCopy();

  return (
    <div>
      {asOf ? <p className="mb-3 text-xs text-m-text-muted">As of {fmtDay(asOf)}</p> : null}
      {loading ? <UiLoading label="Loading follow-ups" /> : null}
      {!loading && error ? <UiError title="Today" error={error} /> : null}
      {!loading && !error && !rows.length ? (
        <CrmEmptyState
          title={empty.title}
          body={empty.body}
          action={
            <>
              <Link href={CRM_ACCOUNTS_HREF} className="ui-btn px-4">
                Accounts
              </Link>
              <Link href={CRM_OPPORTUNITIES_HREF} className="ui-btn px-4">
                Opportunities
              </Link>
            </>
          }
        />
      ) : null}
      {!loading && !error && rows.length ? (
        <div className="ui-card overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-m-border text-[11px] uppercase tracking-wide text-m-text-muted">
              <tr>
                <th className="px-4 py-2 font-medium">Due</th>
                <th className="px-4 py-2 font-medium">Type</th>
                <th className="px-4 py-2 font-medium">Account / Opp</th>
                <th className="px-4 py-2 font-medium">Body</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(function (row) {
                return (
                  <tr key={row.id} className="border-b border-m-border/70 last:border-0">
                    <td className="whitespace-nowrap px-4 py-3 text-white">{fmtDay(row.followUpAt)}</td>
                    <td className="px-4 py-3 text-white">{row.label || row.type}</td>
                    <td className="px-4 py-3">
                      <Link href={row.href} className="text-m-accent hover:underline">
                        {row.opportunityId || row.accountCustNum || "Open"}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-white">{row.body || "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
