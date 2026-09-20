import { crmTelHref } from "../../lib/crm/fieldSales";

export default function CrmCallButton({
  phone,
  label,
  className,
}: {
  phone?: string | null;
  label?: string;
  className?: string;
}) {
  const href = crmTelHref(phone);
  const text = label || "Call";
  const cls =
    className || "ui-btn-primary inline-flex min-h-11 items-center justify-center px-3 text-sm";
  if (!href) {
    return (
      <span className={cls + " cursor-not-allowed opacity-50"} aria-disabled="true">
        {text}
      </span>
    );
  }
  return (
    <a href={href} className={cls}>
      {text}
    </a>
  );
}
