import { crmActivityTypeLabel } from "../../lib/crm/activitiesMvpModel";

/** Compact Call / Email / Note / Next action chip. No Collections chrome. */
export default function CrmActivityTypeChip({
  type,
  label,
}: {
  type?: string;
  label?: string;
}) {
  const text = label || crmActivityTypeLabel(type);
  const kind = String(type || label || "note").toLowerCase();
  const tone =
    kind === "call"
      ? "border-m-accent/40 bg-m-accent/15 text-m-accent"
      : kind === "email"
        ? "border-m-accent-2/45 bg-m-accent-2/20 text-white"
        : kind === "meeting" || kind === "meet"
          ? "border-sky-400/40 bg-sky-400/10 text-sky-100"
          : kind.indexOf("next") >= 0
          ? "border-amber-400/35 bg-amber-400/10 text-amber-100"
          : "border-m-border bg-m-dark/60 text-m-text-muted";
  return (
    <span className={"inline-flex min-h-6 items-center rounded-full border px-2.5 text-[11px] font-semibold uppercase tracking-wide " + tone}>
      {text}
    </span>
  );
}
