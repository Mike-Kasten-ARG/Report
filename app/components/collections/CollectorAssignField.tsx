"use client";

import { useState } from "react";
import {
  UNASSIGNED_OWNER_LABEL,
  displayCollectorOwner,
  type CollectorChoice,
} from "../../lib/collections/assignment";

export default function CollectorAssignField({
  customerKey,
  customerName,
  owner,
  collectors,
  disabled,
  onSave,
}: {
  customerKey: string;
  customerName?: string | null;
  owner: string | null;
  collectors: CollectorChoice[];
  disabled?: boolean;
  onSave: (customerKey: string, owner: string | null) => Promise<void> | void;
}) {
  const [busy, setBusy] = useState(false);
  const current = owner || "";

  return (
    <label className="block min-w-[8rem]">
      <span className="sr-only">Collector for {customerName || customerKey}</span>
      <select
        className="min-h-10 w-full rounded-lg border border-m-border bg-m-dark px-2 py-1.5 text-sm text-m-text focus:border-m-accent focus:outline-none focus:ring-2 focus:ring-m-accent/25"
        value={current}
        disabled={disabled || busy}
        aria-label={"Assign collector for " + (customerName || customerKey)}
        onChange={function (event) {
          const next = event.target.value;
          setBusy(true);
          Promise.resolve(onSave(customerKey, next || null))
            .catch(function () {
              return null;
            })
            .finally(function () {
              setBusy(false);
            });
        }}
      >
        <option value="">{UNASSIGNED_OWNER_LABEL}</option>
        {collectors.map(function (row) {
          return (
            <option key={row.owner} value={row.owner}>
              {displayCollectorOwner(row.owner)}
            </option>
          );
        })}
      </select>
    </label>
  );
}
