import { askSessionScopeKey, selectAskHistory } from "../ask/history";
import { ASK_SEND_MAX_TURNS, ASK_SEND_SELECT_TENANT_HINT } from "./types";

/** Same #430 selection the server uses for a Master with no tenant. */
export function noTenantMasterAskSendSelection(history: unknown) {
  const salesman = "all";
  return selectAskHistory(history, {
    dataAnswer: false,
    scope: null,
    salesman: salesman,
    sessionKey: askSessionScopeKey(null, salesman),
    limit: ASK_SEND_MAX_TURNS,
  });
}

export function askSendHistoryCounts(selected: { forModel: unknown[]; raw: unknown[] }) {
  const kept = selected.forModel.length;
  const dropped = Math.max(0, selected.raw.length - kept);
  return { kept: kept, dropped: dropped };
}

export function noTenantMasterDroppedTurnsNote(dropped: number): string {
  if (!(dropped > 0)) return "";
  const noun = dropped === 1 ? "tenant turn" : "tenant turns";
  return String(dropped) + " " + noun + " left out — select a tenant to include them";
}

export function noTenantMasterAskSendPreview(history: unknown) {
  const selected = noTenantMasterAskSendSelection(history);
  const counts = askSendHistoryCounts(selected);
  return {
    kept: counts.kept,
    dropped: counts.dropped,
    droppedNote: counts.kept > 0 ? noTenantMasterDroppedTurnsNote(counts.dropped) : "",
    allDroppedHint: counts.kept === 0 && counts.dropped > 0 ? ASK_SEND_SELECT_TENANT_HINT : "",
  };
}
