import { DEFAULT_AR_SEND_ALLOWLIST, type SendGate } from "./types";

/** Visible chip/label. Full reason lives in the tooltip / modal body. */
export const AR_HELD_LABEL = "Held";
export const AR_HELD_OFF_LIST = "Held (not on send allowlist)";
export const AR_HELD_AUTOSEND_OFF = "Held: needs approval (autosend off)";
export const AR_HELD_NOT_OPEN = "Held: invoice not open";
export const AR_HELD_FALLBACK = "Held (not sent)";

/** Server email_log.error strings from #396 (`HELD_CPO_LABEL`, `INVOICE_NOT_OPEN_EMAIL`). */
const API_HELD_CPO = "Held: needs CPO approval";
const API_NOT_OPEN = "Invoice is not open";

export function arHeldTitle(opts: {
  error?: string | null;
  invoiceStatus?: string | null;
  sendGate?: SendGate | string | null;
  emailStatus?: string | null;
}): string {
  const invoiceStatus = String(opts.invoiceStatus || "").trim().toLowerCase();
  const err = String(opts.error || "").trim();
  const gate = String(opts.sendGate || "").trim().toLowerCase();
  if (invoiceStatus === "paid" || invoiceStatus === "void" || err === API_NOT_OPEN || /invoice is not open/i.test(err)) {
    return AR_HELD_NOT_OPEN;
  }
  if (gate === "held") return AR_HELD_OFF_LIST;
  if (err === API_HELD_CPO || /needs cpo approval/i.test(err)) return AR_HELD_AUTOSEND_OFF;
  if (String(opts.emailStatus || "").trim().toLowerCase() === "held" && gate === "allowed") {
    return AR_HELD_AUTOSEND_OFF;
  }
  return AR_HELD_FALLBACK;
}

export function arOffListSendCopy(toEmail?: string | null): string {
  const to = String(toEmail || "").trim() || "This recipient";
  return to + " isn't on the send allowlist, so this will stay Held.";
}

export function isArRecipientOffList(email?: { sendGate?: string | null } | null): boolean {
  return String((email && email.sendGate) || "").trim().toLowerCase() === "held";
}

export function isArHeldSendResult(email?: { status?: string | null } | null): boolean {
  return String((email && email.status) || "").trim().toLowerCase() === "held";
}

/** Held 200 is not success: keep the Send modal open and show the reason. */
export function arSendModalAfterSend(
  email?: { status?: string | null; error?: string | null; sendGate?: string | null } | null,
  invoiceStatus?: string | null
): { stayOpen: boolean; heldMessage: string } {
  if (!isArHeldSendResult(email)) {
    return { stayOpen: false, heldMessage: "" };
  }
  return {
    stayOpen: true,
    heldMessage: arHeldTitle({
      error: email && email.error,
      invoiceStatus: invoiceStatus,
      sendGate: email && email.sendGate,
      emailStatus: email && email.status,
    }),
  };
}

/** Checkbox copy from the #396 allowlist (server-supplied). Never reads client env. */
export function arAutoSendAllowlistLabel(emails?: string[] | null): string {
  const list: string[] = [];
  const seen: Record<string, boolean> = {};
  const raw = emails && emails.length ? emails : [DEFAULT_AR_SEND_ALLOWLIST];
  for (let i = 0; i < raw.length; i++) {
    const email = String(raw[i] || "").trim().toLowerCase();
    if (!email || seen[email]) continue;
    seen[email] = true;
    list.push(email);
  }
  if (!list.length) list.push(DEFAULT_AR_SEND_ALLOWLIST);
  if (list.length === 1) {
    return "Auto-send (only " + list[0] + " is approved to receive email)";
  }
  if (list.length <= 3) {
    return "Auto-send (only " + list.join(", ") + " are approved to receive email)";
  }
  return "Auto-send (" + list.length + " addresses are approved to receive email)";
}

export function arSentDeliveryLabel(deliveryStatus?: string | null): { text: string; warn: boolean } | null {
  const key = String(deliveryStatus || "").trim().toLowerCase();
  if (key === "delivered") return { text: "Sent · Delivered", warn: false };
  if (key === "bounced") return { text: "Sent · Bounced", warn: true };
  if (key === "complained") return { text: "Sent · Complained", warn: true };
  if (key === "failed") return { text: "Sent · Failed", warn: true };
  return null;
}
