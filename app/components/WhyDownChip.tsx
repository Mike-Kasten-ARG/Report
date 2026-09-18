"use client";

import { useSession } from "next-auth/react";
import { openAskMike } from "../lib/askMikeOpen";
import {
  sanitizeWhyDownContext,
  WHY_DOWN_CHIP_LABEL,
  whyDownIsDown,
  whyDownQuestion,
  type WhyDownContext,
} from "../lib/bi/whyDown";
import { ASK_MIKE_TAB_ID, canAccessTab } from "../lib/nav/tabs";

export function WhyDownChip({
  context,
  hidden,
  className,
}: {
  context: WhyDownContext | null | undefined;
  hidden?: boolean;
  className?: string;
}) {
  const { data: session } = useSession();
  const canAskMike = canAccessTab(
    {
      isMaster: !!(session && session.user && session.user.isMaster),
      allowedTabs: session && session.user ? session.user.allowedTabs : null,
    },
    ASK_MIKE_TAB_ID
  );
  const ctx = sanitizeWhyDownContext(context);
  if (hidden || !canAskMike || !ctx) return null;
  if (
    !whyDownIsDown({
      current: ctx.current,
      prior: ctx.prior,
      delta: ctx.delta,
      pct: ctx.pct,
    })
  ) {
    return null;
  }
  return (
    <button
      type="button"
      data-bi-why-down="true"
      onClick={function () {
        openAskMike(whyDownQuestion(ctx), { whyDownContext: ctx });
      }}
      className={
        className ||
        "min-h-11 text-[11px] font-medium text-red-300 hover:text-white px-2"
      }
    >
      {WHY_DOWN_CHIP_LABEL}
    </button>
  );
}
