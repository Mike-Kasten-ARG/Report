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
      ? "bg-emerald-500/15 text-emerald-300"
      : status === "presented"
        ? "bg-sky-500/15 text-sky-300"
        : status === "declined"
          ? "bg-rose-500/15 text-rose-300"
          : "bg-white/10 text-m-text-muted";
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{ESTIMATE_STATUS_LABEL[status]}</span>
  );
}

export function InvoiceStatusChip({ status }: { status: InvoiceStatus }) {
  const tone =
    status === "paid"
      ? "bg-emerald-500/15 text-emerald-300"
      : status === "partial"
        ? "bg-amber-500/15 text-amber-300"
        : status === "void"
          ? "bg-rose-500/15 text-rose-300"
          : "bg-sky-500/15 text-sky-300";
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{INVOICE_STATUS_LABEL[status]}</span>
  );
}

export function MarginChip({ margin, settings }: { margin: number; settings: PricingSettings }) {
  const tone = marginTone(margin, settings.targetMargin);
  const cls = tone === "good" ? "text-emerald-300" : tone === "warn" ? "text-amber-300" : "text-rose-300";
  return <span className={`text-xs font-medium ${cls}`}>{Math.round(margin * 1000) / 10}% margin</span>;
}
