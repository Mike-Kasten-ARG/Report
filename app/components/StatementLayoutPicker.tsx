"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { querySuffix, tenantLabelFromSession } from "../lib/auth/tenantFilter";
import type { StatementLayoutKind } from "../lib/glStatementLayout";
import { useSelectedTenantId } from "../lib/useTenantScope";

type LayoutRow = {
  id: string;
  name: string;
  isActive: boolean;
};

export default function StatementLayoutPicker({
  kind,
  onActivated,
}: {
  kind: StatementLayoutKind;
  onActivated?: () => void;
}) {
  const tenantId = useSelectedTenantId();
  const { data } = useSession();
  const [layouts, setLayouts] = useState<LayoutRow[]>([]);
  const [customer, setCustomer] = useState("");
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [activeId, setActiveId] = useState("");
  const [busy, setBusy] = useState(false);
  const scopeLabel = tenantLabelFromSession(data && data.user);
  const customerLabel =
    loadedFor === tenantId ? customer || (!tenantId ? scopeLabel : "") : "";

  useEffect(
    function () {
      let cancelled = false;
      setCustomer("");
      setLoadedFor(null);
      fetch("/api/gl/statements/layout" + querySuffix(new URLSearchParams({ kind: kind }), tenantId))
        .then(function (res) {
          return res.json();
        })
        .then(function (body) {
          if (cancelled || (body && body.error)) return;
          const rows = (body.layouts || []) as LayoutRow[];
          setLayouts(rows);
          setActiveId(body.active && body.active.id ? String(body.active.id) : "");
          setCustomer((body.customer && body.customer.displayLabel) || "");
          setLoadedFor(tenantId);
        })
        .catch(function () {
          return;
        });
      return function () {
        cancelled = true;
      };
    },
    [kind, tenantId]
  );

  async function activate(id: string) {
    if (!id || id === activeId) return;
    setBusy(true);
    try {
      const res = await fetch("/api/gl/statements/layout" + querySuffix(new URLSearchParams(), tenantId), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: id }),
      });
      const body = await res.json();
      if (res.ok && body && body.id) {
        setActiveId(body.id);
        if (onActivated) onActivated();
      }
    } catch {
      /* keep current */
    }
    setBusy(false);
  }

  const builderHref = "/gl-dash/statements/builder?kind=" + kind;

  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="statement-layout-picker">
      {layouts.length ? (
        <label className="flex items-center gap-2 text-[11px] uppercase tracking-wide text-commentary">
          Layout
          <select
            className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-white min-h-11"
            value={activeId}
            disabled={busy}
            onChange={function (e) {
              activate(e.target.value);
            }}
          >
            {layouts.map(function (row) {
              return (
                <option key={row.id} value={row.id}>
                  {row.name}
                  {row.isActive ? " (Active)" : ""}
                </option>
              );
            })}
          </select>
        </label>
      ) : null}
      <Link href={builderHref} className="ui-btn">
        Statement Builder
      </Link>
      {customerLabel ? <span className="text-[11px] text-commentary">Saved for {customerLabel}</span> : null}
    </div>
  );
}
