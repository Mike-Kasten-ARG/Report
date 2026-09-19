"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { openAskMike } from "../lib/askMikeOpen";
import type { BriefCardDrill, BriefFollowUp } from "../lib/briefCardDrill";
import Icon from "./icons/Icon";

export function BriefDrillChrome({
  drill,
  canAskMike,
}: {
  drill: BriefCardDrill;
  canAskMike: boolean;
}) {
  const showWhy = !!(canAskMike && drill && drill.whyQuestion);
  const show360 = !!(drill && drill.mike360 && drill.mike360.href);
  if (!showWhy && !show360) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-0 mt-1 px-0.5">
      {showWhy ? (
        <button
          type="button"
          onClick={function () {
            openAskMike(drill.whyQuestion, {
              predict: !!drill.predict,
              whyDownContext: drill.whyDownContext || null,
            });
          }}
          className="min-h-11 inline-flex items-center gap-0.5 text-[11px] font-medium text-drill hover:text-white"
        >
          {drill.whyLabel || "Ask why"}
          <Icon name="chevron-right" size={16} />
        </button>
      ) : null}
      {show360 ? (
        <Link
          href={drill.mike360!.href}
          className="min-h-11 inline-flex items-center text-[11px] font-medium text-drill hover:text-white"
          title={"Open " + drill.mike360!.label + " with current filters"}
        >
          {drill.mike360!.label}
        </Link>
      ) : null}
    </div>
  );
}

export function BriefKpiDrill({
  drill,
  canAskMike,
  children,
}: {
  drill: BriefCardDrill;
  canAskMike: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col h-full">
      <Link href={drill.dashHref} className="block h-full cursor-pointer" title={"Open " + drill.dashLabel}>
        {children}
      </Link>
      <BriefDrillChrome drill={drill} canAskMike={canAskMike} />
    </div>
  );
}

export function BriefFollowUpChips({
  items,
  canAskMike,
}: {
  items: BriefFollowUp[];
  canAskMike: boolean;
}) {
  if (!canAskMike || !items.length) return null;
  return (
    <div className="mt-5">
      <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-2">Ask Mike why</p>
      <div className="flex flex-wrap gap-1.5">
        {items.map(function (item) {
          return (
            <button
              key={item.label}
              type="button"
              onClick={function () {
                openAskMike(item.question);
              }}
              className="min-h-11 text-[11px] px-3 py-2 rounded-full border border-m-border text-m-text-muted hover:text-white hover:border-m-accent/50"
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
