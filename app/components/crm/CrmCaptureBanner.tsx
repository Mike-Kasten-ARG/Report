"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CRM_CAPTURE_HREF, captureStatusCopy, crmCaptureProviderLabel } from "../../lib/crm/captureModel";
import { fetchCrmCaptureStatus, type CrmCaptureStatus } from "../../lib/crm/captureClient";

/** Empty / not-connected state for mailbox + calendar capture. */
export default function CrmCaptureBanner({ compact }: { compact?: boolean }) {
  const [status, setStatus] = useState<CrmCaptureStatus | null>(null);

  useEffect(
    function () {
      let cancelled = false;
      fetchCrmCaptureStatus().then(function (data) {
        if (!cancelled) setStatus(data);
      });
      return function () {
        cancelled = true;
      };
    },
    []
  );

  if (!status) return null;
  const copy = captureStatusCopy(status);
  const mailbox = status.mailboxes[0];
  const connectedLabel = mailbox
    ? crmCaptureProviderLabel(mailbox.provider) + (mailbox.mailboxEmail ? " · " + mailbox.mailboxEmail : "")
    : "";

  return (
    <div
      className={
        "rounded-xl border px-4 py-3 " +
        (status.connected ? "border-m-border bg-m-card/40" : "border-amber-400/30 bg-amber-400/5")
      }
      data-crm-slot="mailbox-capture"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">{copy.title}</p>
          {compact ? null : <p className="mt-1 text-sm text-m-text-muted">{copy.body}</p>}
          {status.connected && connectedLabel ? (
            <p className="mt-1 text-xs text-m-text-muted">{connectedLabel}</p>
          ) : null}
        </div>
        <Link href={CRM_CAPTURE_HREF} className="ui-btn-primary px-3 text-sm">
          {status.connected ? "Mailbox settings" : "Connect mailbox"}
        </Link>
      </div>
    </div>
  );
}
