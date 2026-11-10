import { fetchResendLastEvent, type FetchLike } from "./mail";
import { DELIVERY_REFRESH_BATCH, isTerminalDelivery, terminalDeliveryStatus, type ArEmailLog } from "./types";
import type { ArStore } from "./store";

export async function captureDeliveryStatus(opts: {
  email: ArEmailLog;
  store: ArStore;
  env?: NodeJS.Dict<string>;
  fetchImpl?: FetchLike;
  now?: Date;
}) {
  const resendId = String(opts.email.resend_id || "").trim();
  if (!resendId) return opts.email;
  try {
    const got = await fetchResendLastEvent({
      resendId: resendId,
      env: opts.env,
      fetchImpl: opts.fetchImpl,
    });
    const checked = (opts.now || new Date()).toISOString();
    const next: ArEmailLog = {
      ...opts.email,
      delivery_status: terminalDeliveryStatus(got.lastEvent) || opts.email.delivery_status,
      delivery_checked_at: checked,
    };
    return (await opts.store.updateDeliveryStatus({
      id: next.id,
      deliveryStatus: next.delivery_status,
      deliveryCheckedAt: checked,
    })) || opts.email;
  } catch {
    return opts.email;
  }
}

export async function refreshDeliveryStatuses(opts: {
  store: ArStore;
  env?: NodeJS.Dict<string>;
  fetchImpl?: FetchLike;
  now?: Date;
  limit?: number;
}) {
  const limit = opts.limit == null ? DELIVERY_REFRESH_BATCH : opts.limit;
  const rows = await opts.store.listDeliveryRefreshBatch(limit);
  const updated: ArEmailLog[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row.resend_id || isTerminalDelivery(row.delivery_status)) continue;
    try {
      const next = await captureDeliveryStatus({
        email: row,
        store: opts.store,
        env: opts.env,
        fetchImpl: opts.fetchImpl,
        now: opts.now,
      });
      updated.push(next);
    } catch {
      // A retrieve miss must not fail the cron run.
    }
  }
  return { checked: rows.length, updated: updated.length, emails: updated };
}
