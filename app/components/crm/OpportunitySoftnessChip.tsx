"use client";

import Link from "next/link";
import type { OpportunityVarianceSoftness } from "../../lib/crm/opportunityVariance";

function toneClass(softness: OpportunityVarianceSoftness | null, loading: boolean) {
  if (loading || !softness) return "border-m-border text-m-text-muted";
  if (softness.status === "unlinked" || softness.status === "error") return "border-m-border text-m-text-muted";
  if (softness.direction === "down") return "border-red-400/50 bg-red-500/10 text-red-200";
  if (softness.direction === "up") return "border-green-400/50 bg-green-500/10 text-green-200";
  return "border-m-border bg-m-dark/50 text-white/80";
}

export default function OpportunitySoftnessChip({
  softness,
  loading,
  size = "table",
}: {
  softness: OpportunityVarianceSoftness | null;
  loading?: boolean;
  size?: "table" | "card" | "detail";
}) {
  const busy = !!loading && !softness;
  const headline = busy ? "Account…" : softness ? softness.headline : "No account";
  const reason = softness ? softness.reason : "Link an account to see YTD vs last year.";
  const href = softness && softness.accountHref ? softness.accountHref : "";
  const compact = size === "card";
  const className =
    "inline-flex max-w-full flex-col rounded-md border px-2 py-1 " +
    (compact ? "text-[10px] leading-tight" : "text-[11px] leading-snug") +
    " " +
    toneClass(softness, busy);

  const body = (
    <span className={className} data-testid="opp-softness" title={reason} aria-label={headline + ". " + reason}>
      <span className="font-medium">{headline}</span>
      {size !== "card" && !busy ? <span className="mt-0.5 text-[10px] text-current/80">{reason}</span> : null}
    </span>
  );

  if (href) {
    return (
      <Link href={href} className="hover:opacity-90">
        {body}
      </Link>
    );
  }
  return body;
}
