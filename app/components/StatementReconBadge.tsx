"use client";

/**
 * Shared RECONCILED / REVIEW REQUIRED / INCOMPLETE chip used on
 * P&L, Balance Sheet, and Cash Flow. Do not invent a second badge system.
 */

export type StatementReconBadgeModel = {
  status: string;
  label: string;
};

export default function StatementReconBadge({
  recon,
  testId = "gl-statement-recon-badge",
}: {
  recon: StatementReconBadgeModel;
  testId?: string;
}) {
  const ok = recon.status === "reconciled";
  return (
    <span
      data-testid={testId}
      className={
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide " +
        (ok
          ? "bg-emerald-950/50 text-emerald-200 border-emerald-800/60"
          : recon.status === "incomplete"
            ? "bg-slate-800/70 text-slate-200 border-slate-600/60 normal-case"
            : "bg-amber-950/50 text-amber-200 border-amber-800/60")
      }
    >
      {recon.label}
    </span>
  );
}
