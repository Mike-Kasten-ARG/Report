"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import AskMike from "./AskMike";
import { openAskMike } from "../lib/askMikeOpen";
import {
  COLLECTIONS_ASK_WELCOME,
  collectionsAskContextNote,
  collectionsAskStarters,
  collectionsAskSurface,
} from "../lib/collections/askMike";

/** Drawer + event listener. Mount outside the transformed sidebar so the overlay is viewport-fixed. */
export default function CollectionsAskMikeHost({
  onOpenChange,
}: {
  onOpenChange?: (open: boolean) => void;
}) {
  const pathname = usePathname() || "";
  const surface = collectionsAskSurface(pathname);
  const [askOpen, setAskOpen] = useState(false);
  const [askPending, setAskPending] = useState("");
  const [askPendingPredict, setAskPendingPredict] = useState(false);
  const [askPendingSaved, setAskPendingSaved] = useState(false);

  useEffect(() => {
    function onAsk(event: Event) {
      const detail = (event as CustomEvent).detail || {};
      setAskPending(String(detail.question || "").trim());
      setAskPendingPredict(detail.predict === true);
      setAskPendingSaved(detail.saved === true);
      setAskOpen(true);
      if (onOpenChange) onOpenChange(true);
    }
    window.addEventListener("mcubed:ask-mike", onAsk);
    return function () {
      window.removeEventListener("mcubed:ask-mike", onAsk);
    };
  }, [onOpenChange]);

  return (
    <AskMike
      open={askOpen}
      onClose={function () {
        setAskOpen(false);
        if (onOpenChange) onOpenChange(false);
      }}
      year="all"
      month="all"
      salesman="all"
      branch="all"
      pendingQuestion={askPending}
      pendingPredict={askPendingPredict}
      pendingSaved={askPendingSaved}
      surface="collections"
      welcome={COLLECTIONS_ASK_WELCOME}
      contextNote={collectionsAskContextNote(surface)}
      starters={collectionsAskStarters(surface)}
      onPendingConsumed={function () {
        setAskPending("");
        setAskPendingPredict(false);
        setAskPendingSaved(false);
      }}
    />
  );
}

export function CollectionsAskMikeButton({ showLabels }: { showLabels: boolean }) {
  return (
    <button
      type="button"
      onClick={function () {
        openAskMike("");
      }}
      className="w-full min-h-11 px-3 py-2 rounded-lg bg-m-accent text-m-on-accent text-sm font-semibold hover:opacity-90"
      title="Ask Mike"
    >
      {showLabels ? "Ask Mike" : "AI"}
    </button>
  );
}

export function CollectionsAskMikeMobileButton() {
  return (
    <button
      type="button"
      onClick={function () {
        openAskMike("");
      }}
      aria-label="Ask Mike"
      className="ml-auto h-11 shrink-0 px-2 sm:px-3 rounded-lg bg-m-accent text-m-on-accent text-sm font-semibold"
    >
      <span className="sm:hidden">AI</span>
      <span className="hidden sm:inline">Ask Mike</span>
    </button>
  );
}
