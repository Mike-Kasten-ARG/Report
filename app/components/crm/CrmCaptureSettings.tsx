"use client";

import { useCallback, useEffect, useState } from "react";
import {
  captureStatusCopy,
  crmCaptureProviderLabel,
  type CrmCaptureProvider,
} from "../../lib/crm/captureModel";
import {
  crmCaptureConnectHref,
  fetchCrmCaptureStatus,
  postCrmCaptureDisconnect,
  postCrmCaptureSync,
  type CrmCaptureStatus,
} from "../../lib/crm/captureClient";
import CrmEmptyState from "./CrmEmptyState";
import CrmListPending from "./CrmListPending";
import { crmUserFacingError } from "../../lib/crm/userFacing";

export default function CrmCaptureSettings({
  justConnected,
  error: initialError,
}: {
  justConnected?: boolean;
  error?: string;
}) {
  const [status, setStatus] = useState<CrmCaptureStatus | null>(null);
  const [error, setError] = useState(crmUserFacingError(initialError, ""));
  const [busy, setBusy] = useState("");

  const load = useCallback(function () {
    let cancelled = false;
    fetchCrmCaptureStatus().then(function (data) {
      if (cancelled) return;
      setStatus(data);
      if (data.error) setError(crmUserFacingError(data.error));
    });
    return function () {
      cancelled = true;
    };
  }, []);

  useEffect(
    function () {
      return load();
    },
    [load]
  );

  async function onSync(provider?: CrmCaptureProvider) {
    setBusy("sync:" + (provider || "all"));
    setError("");
    const result = await postCrmCaptureSync(provider);
    setBusy("");
    if (!result.ok) {
      setError(crmUserFacingError(result.error || "Sync failed"));
      return;
    }
    load();
  }

  async function onDisconnect(provider?: CrmCaptureProvider) {
    setBusy("disconnect:" + (provider || "all"));
    setError("");
    const result = await postCrmCaptureDisconnect(provider);
    setBusy("");
    if (!result.ok) {
      setError(crmUserFacingError(result.error || "Disconnect failed"));
      return;
    }
    load();
  }

  if (!status) return <CrmListPending label="Reading mailbox status" />;

  const copy = captureStatusCopy(status);
  const providers: CrmCaptureProvider[] = status.providers.length ? status.providers : [];

  return (
    <section className="space-y-4" data-crm-slot="mailbox-settings">
      {justConnected ? (
        <p className="rounded-lg border border-m-accent/40 bg-m-accent/10 px-3 py-2 text-sm text-white">
          Mailbox connected. Sync to pull recent mail and meetings onto matching accounts.
        </p>
      ) : null}
      {error ? (
        <p className="text-sm text-red-300" role="alert">
          {error}
        </p>
      ) : null}

      {!status.configured ? (
        <CrmEmptyState title={copy.title} body={copy.body} />
      ) : null}

      {status.configured && !status.connected ? (
        <CrmEmptyState
          title={copy.title}
          body={copy.body}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {providers.map(function (provider) {
                return (
                  <a key={provider} href={crmCaptureConnectHref(provider)} className="ui-btn-primary px-4">
                    Connect {crmCaptureProviderLabel(provider)}
                  </a>
                );
              })}
            </div>
          }
        />
      ) : null}

      {status.configured && status.connected ? (
        <div className="space-y-3">
          <p className="text-sm text-m-text-muted">{copy.body}</p>
          {status.mailboxes.map(function (row) {
            return (
              <div key={row.provider} className="ui-card px-4 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-white">{crmCaptureProviderLabel(row.provider)}</p>
                    <p className="mt-1 text-sm text-m-text-muted">{row.mailboxEmail || "Connected"}</p>
                    <p className="mt-1 text-xs text-m-text-muted">
                      {row.lastSyncAt ? "Last sync " + row.lastSyncAt.replace("T", " ").slice(0, 16) : "Not synced yet"}
                    </p>
                    {row.lastError ? <p className="mt-1 text-xs text-red-300">{row.lastError}</p> : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="ui-btn-primary px-3"
                      disabled={!!busy}
                      onClick={function () {
                        onSync(row.provider);
                      }}
                    >
                      {busy === "sync:" + row.provider ? "Syncing…" : "Sync now"}
                    </button>
                    <button
                      type="button"
                      className="ui-btn px-3"
                      disabled={!!busy}
                      onClick={function () {
                        onDisconnect(row.provider);
                      }}
                    >
                      Disconnect
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {status.configured && providers.length ? (
        <div className="flex flex-wrap gap-2">
          {providers.map(function (provider) {
            const already = status.mailboxes.some(function (row) {
              return row.provider === provider && row.status === "connected";
            });
            if (already) return null;
            return (
              <a key={provider} href={crmCaptureConnectHref(provider)} className="ui-btn px-4">
                Connect {crmCaptureProviderLabel(provider)}
              </a>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
