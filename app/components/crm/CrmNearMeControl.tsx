"use client";

import type { NearMeStatus } from "../../lib/crm/useNearMe";

export default function CrmNearMeControl({
  status,
  message,
  onNearMe,
  onClear,
}: {
  status: NearMeStatus;
  message: string;
  onNearMe: () => void;
  onClear: () => void;
}) {
  const active = status === "ready";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={active ? "ui-btn-primary px-3" : "ui-btn px-3"}
        disabled={status === "asking"}
        aria-pressed={active}
        onClick={onNearMe}
      >
        {status === "asking" ? "Locating…" : "Near me"}
      </button>
      {active ? (
        <button type="button" className="ui-btn px-3" onClick={onClear}>
          Name sort
        </button>
      ) : null}
      {message ? <p className="text-sm text-m-text-muted">{message}</p> : null}
    </div>
  );
}
