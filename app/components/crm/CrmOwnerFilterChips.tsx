import { crmOwnerChips, type CrmOwnerChip } from "../../lib/crm/ownerFilters";
import type { CrmBookScope } from "../../lib/auth/crmAcl";

export default function CrmOwnerFilterChips({
  scope,
  owner,
  hrefFor,
}: {
  scope?: CrmBookScope | null;
  owner: string;
  hrefFor: (chip: CrmOwnerChip) => string;
}) {
  const chips = crmOwnerChips(scope);
  if (chips.length <= 1) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Owner filter" data-testid="crm-owner-filter">
      {chips.map(function (chip) {
        const active = chip.key === owner;
        return (
          <a
            key={chip.key || "all"}
            href={hrefFor(chip)}
            title={chip.title}
            data-testid={chip.key ? "crm-owner-chip-" + chip.key : "crm-owner-chip-all"}
            className={
              "rounded-full border px-3 py-1 text-xs font-medium " +
              (active
                ? "border-m-accent/60 bg-m-accent/15 text-white"
                : "border-m-border text-m-text-muted hover:border-white/30 hover:text-white")
            }
          >
            {chip.label}
          </a>
        );
      })}
    </div>
  );
}
