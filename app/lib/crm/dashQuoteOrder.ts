/**
 * Manager Dashboard Quote → order panel load.
 * Owner-scope lookup lives here so a failure only degrades this panel.
 */

import type { CrmBookScope } from "../auth/crmRoles";
import { crmUserFacingError } from "./userFacing";
import { emptyQuoteConversionIntel } from "./quoteConversion";
import { summarizeWarehouseQuotes } from "./quoteTruth";
import { scopeForOwnerFilter } from "./rolePreviewApply";
import type { CrmQuoteConversionIntel } from "./quoteTruthModel";

export const DASH_QUOTE_ORDER_FALLBACK = "Failed to load quote conversion";
export const DASH_QUOTE_ORDER_LOG = "[crm-dash-quotes]";

export type DashQuoteOrderPanel = {
  conversion: CrmQuoteConversionIntel;
  ready: boolean;
  error: string;
};

export async function loadDashQuoteOrderPanel(opts: {
  tenantId: string;
  companyTag?: string | null;
  scope: CrmBookScope;
  owner?: string | null;
  lookupOwnerScope?: typeof scopeForOwnerFilter;
  summarize?: typeof summarizeWarehouseQuotes;
}): Promise<DashQuoteOrderPanel> {
  try {
    const lookup = opts.lookupOwnerScope || scopeForOwnerFilter;
    const summarize = opts.summarize || summarizeWarehouseQuotes;
    const narrowed = await lookup(opts.scope, opts.owner, {
      tenantId: opts.tenantId,
      companyTag: opts.companyTag,
    });
    const summary = await summarize({
      tenantId: opts.tenantId,
      companyTag: opts.companyTag,
      scope: opts.owner ? narrowed.scope : opts.scope,
      owner: opts.owner,
      assignedNums: narrowed.assignedNums,
      conversion: true,
    });
    return {
      conversion: summary.conversion,
      ready: true,
      error: "",
    };
  } catch (reason: unknown) {
    const message =
      reason && (reason as Error).message ? String((reason as Error).message) : String(reason);
    console.error(DASH_QUOTE_ORDER_LOG + " owner scope or quote summary failed", message);
    return {
      conversion: emptyQuoteConversionIntel(),
      ready: false,
      error: crmUserFacingError(reason, DASH_QUOTE_ORDER_FALLBACK),
    };
  }
}
