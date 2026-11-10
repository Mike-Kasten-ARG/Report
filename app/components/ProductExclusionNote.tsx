type ExclusionRow = {
  name?: string;
  tag?: string;
  productLabel?: string;
  note?: string;
};

export function productExclusionLine(row: ExclusionRow): string {
  const note = String(row && row.note ? row.note : "").trim();
  if (note) return note;
  const name = String((row && (row.name || row.tag)) || "Tenant").trim() || "Tenant";
  const label = String((row && row.productLabel) || "product").trim() || "product";
  return name + " excluded: no " + label + " access";
}

export default function ProductExclusionNote({
  exclusions,
  className,
}: {
  exclusions?: ExclusionRow[] | null;
  className?: string;
}) {
  const rows = Array.isArray(exclusions) ? exclusions : [];
  if (!rows.length) return null;
  const text = rows
    .map(function (row) {
      return productExclusionLine(row);
    })
    .filter(Boolean)
    .join(" · ");
  if (!text) return null;
  return (
    <p
      className={className || "text-[11px] leading-snug text-m-text-muted"}
      data-testid="product-exclusion-note"
      role="status"
    >
      {text}
    </p>
  );
}
