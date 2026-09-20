"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import {
  CRM_PREVIEW_CHOICES,
  canSwitchCrmRole,
  persistCrmRolePreview,
  readClientCrmPreviewChoice,
} from "../../lib/crm/rolePreview";

export default function CrmRoleSwitch() {
  const { data } = useSession();
  const user = data && data.user;
  const allowed = canSwitchCrmRole({ isMaster: !!(user && user.isMaster) });
  const [choiceId, setChoiceId] = useState("live");

  useEffect(
    function () {
      if (!allowed) return;
      setChoiceId(readClientCrmPreviewChoice().id);
    },
    [allowed]
  );

  if (!allowed) return null;

  return (
    <label className="inline-flex min-h-8 shrink-0 items-center gap-1.5" data-testid="crm-role-switch">
      <span className="hidden text-[10px] font-semibold uppercase tracking-wide text-m-text-muted sm:inline">
        View as
      </span>
      <select
        aria-label="Preview CRM book role"
        data-testid="crm-role-switch-select"
        className="ui-input h-8 min-h-8 w-auto max-w-[11.5rem] py-0 text-xs"
        value={choiceId}
        onChange={function (e) {
          const next = e.target.value;
          setChoiceId(next);
          persistCrmRolePreview(next);
          if (typeof window !== "undefined") window.location.reload();
        }}
      >
        {CRM_PREVIEW_CHOICES.map(function (choice) {
          return (
            <option key={choice.id} value={choice.id} title={choice.title}>
              {choice.label}
            </option>
          );
        })}
      </select>
    </label>
  );
}
