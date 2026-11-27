"use client";

/**
 * SEAM STUB (owner: B / Coder 2). D's estimate editor imports this exact name and props.
 * B replaces the body in PR 2; keep the export name and the props shape.
 */
export type PricebookPick =
  | { kind: "assembly"; modelId: string; mode: "full" | "repair"; installedEquipmentId?: string | null }
  | { kind: "part"; partId: string }
  | { kind: "service"; serviceId: string };

export type PricebookPickerProps = {
  open: boolean;
  /** Installed units at the job location, shown under "At <address>". */
  locationId?: string | null;
  initialTab?: "equipment" | "components" | "services";
  exclude?: string[];
  onPick: (pick: PricebookPick) => void;
  onClose: () => void;
};

export default function PricebookPicker(props: PricebookPickerProps) {
  if (!props.open) return null;
  return (
    <div role="dialog" aria-label="Add from pricebook" className="rounded-lg border border-m-border bg-m-card p-4 text-sm text-m-text-muted" data-testid="service-pricebook-picker-stub">
      The pricebook picker appears here.
      <button type="button" className="ml-3 underline" onClick={props.onClose}>
        Close
      </button>
    </div>
  );
}
