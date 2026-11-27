"use client";

/**
 * SEAM STUB (owner: B / Coder 2). C's job Overview imports this exact name and props.
 * B replaces the body in PR 2; keep the export name and the props shape.
 */
export type EquipmentTableProps = {
  locationId: string;
  /** Job context: shows Quote repair / Quote replace buttons (D's quick-add API). */
  jobId?: string | null;
  onQuote?: (installedEquipmentId: string, mode: "full" | "repair") => void;
};

export default function EquipmentTable(_props: EquipmentTableProps) {
  return (
    <div className="rounded-lg border border-dashed border-m-border p-4 text-sm text-m-text-muted" data-testid="service-equipment-table-stub">
      Equipment at this location appears here.
    </div>
  );
}
