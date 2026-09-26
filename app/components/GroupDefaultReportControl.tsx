"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  CLEAR_GROUP_DEFAULT_LABEL,
  DEFAULT_FOR_GROUP_LABEL,
  GROUP_DEFAULT_REPORT_API_PATH,
  GROUP_DEFAULT_REPORT_CHANGED_EVENT,
  SET_AS_DEFAULT_LABEL,
  groupHasChoices,
  groupReportFromPath,
} from "../lib/groupDefaultReport/catalog";

type DefaultPayload = {
  groupKey?: string;
  reportKey?: string | null;
  href?: string;
  error?: string;
};

function announceChange(detail: { groupKey: string; href: string; reportKey: string | null }) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(GROUP_DEFAULT_REPORT_CHANGED_EVENT, { detail: detail }));
}

export default function GroupDefaultReportControl() {
  const pathname = usePathname() || "";
  const { data: session, status } = useSession();
  const current = groupReportFromPath(pathname);
  const user = session && session.user;
  const canSave = !!(user && user.userId && user.tenantId);
  const show = !!(current && groupHasChoices(current.groupKey) && (status === "unauthenticated" || canSave));

  const [busy, setBusy] = useState(false);
  const [storedKey, setStoredKey] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const load = useCallback(
    async function () {
      if (!current || !canSave) {
        setStoredKey(null);
        setReady(true);
        return;
      }
      try {
        const res = await fetch(
          GROUP_DEFAULT_REPORT_API_PATH + "?groupKey=" + encodeURIComponent(current.groupKey),
          { cache: "no-store" }
        );
        const data = (await res.json().catch(function () {
          return {};
        })) as DefaultPayload;
        if (!res.ok) {
          setStoredKey(null);
          return;
        }
        setStoredKey(data.reportKey ? String(data.reportKey) : null);
      } catch {
        setStoredKey(null);
      } finally {
        setReady(true);
      }
    },
    [canSave, current && current.groupKey]
  );

  useEffect(
    function () {
      setReady(false);
      load();
    },
    [load]
  );

  if (!show || !current) return null;
  if (status === "loading" || !ready) return null;
  if (!canSave) return null;

  const isDefault = storedKey === current.reportKey;

  async function save() {
    if (!current || busy) return;
    setBusy(true);
    try {
      const res = await fetch(GROUP_DEFAULT_REPORT_API_PATH, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupKey: current.groupKey, reportKey: current.reportKey }),
      });
      const data = (await res.json().catch(function () {
        return {};
      })) as DefaultPayload;
      if (!res.ok) return;
      setStoredKey(current.reportKey);
      announceChange({
        groupKey: current.groupKey,
        href: String(data.href || current.href),
        reportKey: current.reportKey,
      });
    } catch {
      // Table missing / demo / network: never crash the report page.
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    if (!current || busy) return;
    setBusy(true);
    try {
      const res = await fetch(GROUP_DEFAULT_REPORT_API_PATH, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupKey: current.groupKey }),
      });
      const data = (await res.json().catch(function () {
        return {};
      })) as DefaultPayload;
      if (!res.ok) return;
      setStoredKey(null);
      announceChange({
        groupKey: current.groupKey,
        href: String(data.href || ""),
        reportKey: null,
      });
    } catch {
      // same: stay on the report
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="mb-2 flex flex-wrap items-center justify-end gap-2"
      data-testid="group-default-report-control"
      data-group-key={current.groupKey}
      data-report-key={current.reportKey}
      role="region"
      aria-label="Default report for this group"
    >
      {isDefault ? (
        <>
          <span className="inline-flex items-center text-xs font-medium text-m-accent" title="This report opens when you click the group in the nav">
            {DEFAULT_FOR_GROUP_LABEL}
          </span>
          <button
            type="button"
            onClick={clear}
            disabled={busy}
            className="text-xs text-m-text-muted underline-offset-2 hover:text-white hover:underline disabled:opacity-50"
            title="Revert to the first report in this group"
          >
            {busy ? "Clearing…" : CLEAR_GROUP_DEFAULT_LABEL}
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={save}
          disabled={busy}
          className="text-xs text-m-text-muted underline-offset-2 hover:text-white hover:underline disabled:opacity-50"
          title="Open this report when you click the group in the nav"
        >
          {busy ? "Saving…" : SET_AS_DEFAULT_LABEL}
        </button>
      )}
    </div>
  );
}
