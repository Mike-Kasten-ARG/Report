import type { AskChatMsg } from "../ask/history";
import type { AskSendSurface } from "./types";

function esc(value: unknown) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function askSendSurfaceLabel(surface: AskSendSurface): string {
  if (surface === "crm") return "CRM";
  if (surface === "collections") return "Collections";
  return "BI";
}

export function askSendEtDate(now: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "short",
    day: "numeric",
  }).formatToParts(now);
  const map: Record<string, string> = {};
  for (let i = 0; i < parts.length; i++) map[parts[i].type] = parts[i].value;
  return (map.month || "") + " " + (map.day || "") + ", " + (map.year || "");
}

export function stripAskSendSubjectControls(value: unknown): string {
  return String(value == null ? "" : value).replace(/[\u0000-\u001F\u007F]/g, "").trim();
}

export function askSendSubject(opts: {
  surface: AskSendSurface;
  tenantName: string;
  now?: Date;
}) {
  const tenant = stripAskSendSubjectControls(opts.tenantName) || "Ask Mike";
  return stripAskSendSubjectControls(
    "Ask Mike conversation: " +
      askSendSurfaceLabel(opts.surface) +
      " · " +
      tenant +
      " · " +
      askSendEtDate(opts.now || new Date())
  );
}

function turnLabel(role: string) {
  return role === "user" ? "You" : "Mike";
}

/** Q/A only. Never include tool output, SQL, or system prompts. */
export function composeSendToMeMail(opts: {
  surface: AskSendSurface;
  tenantName: string;
  turns: AskChatMsg[];
  now?: Date;
}) {
  const subject = askSendSubject({
    surface: opts.surface,
    tenantName: opts.tenantName,
    now: opts.now,
  });
  const label = askSendSurfaceLabel(opts.surface);
  const tenant = String(opts.tenantName || "").trim() || "Ask Mike";
  const asOf = askSendEtDate(opts.now || new Date());
  const blocks: string[] = [];
  const textParts: string[] = [];
  for (let i = 0; i < opts.turns.length; i++) {
    const turn = opts.turns[i];
    const role = turn.role === "user" ? "user" : "assistant";
    const who = turnLabel(role);
    const content = String(turn.content || "");
    blocks.push(
      "<tr><td style=\"padding-top:14px;color:#9e8fb8;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;font-weight:700;\">" +
        esc(who) +
        "</td></tr>" +
        "<tr><td style=\"padding-top:4px;color:#ffffff;font-size:14px;line-height:1.55;white-space:pre-wrap;\">" +
        esc(content) +
        "</td></tr>"
    );
    textParts.push(who + ":\n" + content);
  }
  const html =
    "<!doctype html><html><body style=\"margin:0;background:#140f1c;color:#ffffff;font-family:Arial,sans-serif;\">" +
    "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background:#140f1c;\">" +
    "<tr><td style=\"padding:24px;\">" +
    "<table role=\"presentation\" width=\"560\" cellpadding=\"0\" cellspacing=\"0\" style=\"max-width:560px;margin:0 auto;\">" +
    "<tr><td style=\"color:#1E90FF;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;font-weight:700;\">Ask Mike</td></tr>" +
    "<tr><td style=\"padding-top:8px;color:#ffffff;font-size:20px;font-weight:700;\">" +
    esc(label) +
    " conversation</td></tr>" +
    "<tr><td style=\"padding-top:6px;color:#9e8fb8;font-size:12px;\">" +
    esc(tenant) +
    " · " +
    esc(asOf) +
    " · America/New_York</td></tr>" +
    blocks.join("") +
    "<tr><td style=\"padding-top:20px;color:#9e8fb8;font-size:11px;\">This conversation was emailed at your request.</td></tr>" +
    "</table></td></tr></table></body></html>";
  const text =
    "Ask Mike conversation: " +
    label +
    " · " +
    tenant +
    " · " +
    asOf +
    "\n\n" +
    textParts.join("\n\n") +
    "\n\nThis conversation was emailed at your request.";
  return { subject: subject, html: html, text: text };
}
