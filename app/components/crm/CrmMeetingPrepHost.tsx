"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchCrmMeetingPrepContext } from "../../lib/crm/meetingPrepClient";
import type { CrmMeetingPrepContext } from "../../lib/crm/meetingPrep";
import type { OpenCrmMeetingPrepOpts } from "../../lib/crm/meetingPrepOpen";
import MeetingPrepDrawer from "./MeetingPrepDrawer";

/** Viewport-fixed meeting Brief drawer. Same event pattern as Ask Mike. */
export default function CrmMeetingPrepHost() {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [context, setContext] = useState<CrmMeetingPrepContext | null>(null);

  const close = useCallback(function () {
    setOpen(false);
  }, []);

  useEffect(
    function () {
      function onPrep(event: Event) {
        const detail = ((event as CustomEvent).detail || {}) as OpenCrmMeetingPrepOpts;
        const accountId = String(detail.accountId || "").trim();
        if (!accountId) return;
        setOpen(true);
        setLoading(true);
        setError("");
        setContext(null);
        fetchCrmMeetingPrepContext({
          accountId: accountId,
          opportunityName: detail.opportunityName,
          followUpAt: detail.followUpAt,
          salesman: detail.salesman,
        })
          .then(function (next) {
            setContext(next);
            setLoading(false);
          })
          .catch(function (err) {
            setError(err && err.message ? String(err.message) : "Failed to prep this meeting");
            setLoading(false);
          });
      }
      window.addEventListener("mcubed:crm-meeting-prep", onPrep);
      return function () {
        window.removeEventListener("mcubed:crm-meeting-prep", onPrep);
      };
    },
    []
  );

  return <MeetingPrepDrawer open={open} loading={loading} error={error} context={context} onClose={close} />;
}
