import { marginTone, type PricingSettings } from "../../lib/service/pricing";
import {
  ESTIMATE_STATUS_LABEL,
  INVOICE_STATUS_LABEL,
  type EstimateStatus,
  type InvoiceStatus,
} from "../../lib/service/dView";

export function EstimateStatusChip({ status }: { status: EstimateStatus }) {
  const tone =
    status === "sold"
      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200"
      : status === "presented"
        ? "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200"
        : status === "declined"
          ? "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200"
          : "bg-slate-200 text-slate-800 dark:bg-white/10 dark:text-slate-200";
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{ESTIMATE_STATUS_LABEL[status]}</span>
  );
}

export function InvoiceStatusChip({
  status,
  pendingSync,
  print,
}: {
  status: InvoiceStatus;
  pendingSync?: boolean;
  print?: boolean;
}) {
  if (pendingSync && !print) {
    return (
      <span className="inline-flex flex-wrap items-center justify-end gap-1">
        <span
          data-testid="invoice-pending-sync"
          className="service-pending-sync service-no-print inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-500/20 dark:text-amber-200"
        >
          Pending sync
        </span>
        {status !== "unpaid" && status !== "draft" ? (
          <span className="inline-flex rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-800 dark:bg-sky-500/20 dark:text-sky-200">
            {INVOICE_STATUS_LABEL[status]}
          </span>
        ) : (
          <span className="service-print-only inline-flex rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-800">
            {INVOICE_STATUS_LABEL[status]}
          </span>
        )}
      </span>
    );
  }
  const tone =
    status === "paid"
      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200"
      : status === "partial"
        ? "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200"
        : status === "void"
          ? "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200"
          : status === "draft"
            ? "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200"
            : "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200";
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{INVOICE_STATUS_LABEL[status]}</span>
  );
}

export function MarginChip({ margin, settings }: { margin: number; settings: PricingSettings }) {
  const tone = marginTone(margin, settings.targetMargin);
  const cls =
    tone === "good"
      ? "text-emerald-800 dark:text-emerald-300"
      : tone === "warn"
        ? "text-amber-900 dark:text-amber-300"
        : "text-rose-800 dark:text-rose-300";
  return <span className={`text-xs font-medium ${cls}`}>{Math.round(margin * 1000) / 10}% margin</span>;
}
