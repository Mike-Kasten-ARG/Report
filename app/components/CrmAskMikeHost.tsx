"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import AskMike from "./AskMike";
import {
  CRM_ASK_WELCOME,
  crmAccountIdFromPath,
  crmAskContextNote,
  crmAskStarters,
  crmAskSurface,
} from "../lib/crm/askMike";

/** Drawer + event listener. Mount outside CRM chrome so the overlay is viewport-fixed. */
export default function CrmAskMikeHost() {
  const pathname = usePathname() || "";
  const surface = crmAskSurface(pathname);
  const account = crmAccountIdFromPath(pathname);
  const [askOpen, setAskOpen] = useState(false);
  const [askPending, setAskPending] = useState("");
  const [askPendingPredict, setAskPendingPredict] = useState(false);
  const [askPendingSaved, setAskPendingSaved] = useState(false);
  const [askPendingPrep, setAskPendingPrep] = useState<unknown>(null);

  useEffect(() => {
    function onAsk(event: Event) {
      const detail = (event as CustomEvent).detail || {};
      setAskPending(String(detail.question || "").trim());
      setAskPendingPredict(detail.predict === true);
      setAskPendingSaved(detail.saved === true);
      setAskPendingPrep(detail.prepContext || null);
      setAskOpen(true);
    }
    window.addEventListener("mcubed:ask-mike", onAsk);
    return function () {
      window.removeEventListener("mcubed:ask-mike", onAsk);
    };
  }, []);

  return (
    <AskMike
      open={askOpen}
      onClose={function () {
        setAskOpen(false);
      }}
      year="all"
      month="all"
      salesman="all"
      branch="all"
      customer={account}
      pendingQuestion={askPending}
      pendingPredict={askPendingPredict}
      pendingSaved={askPendingSaved}
      pendingPrepContext={askPendingPrep}
      surface="crm"
      welcome={CRM_ASK_WELCOME}
      contextNote={crmAskContextNote(surface)}
      starters={crmAskStarters(surface, { accountId: account })}
      onPendingConsumed={function () {
        setAskPending("");
        setAskPendingPredict(false);
        setAskPendingSaved(false);
        setAskPendingPrep(null);
      }}
    />
  );
}
