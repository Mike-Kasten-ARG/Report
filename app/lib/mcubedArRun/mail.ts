import {
  buildInvoiceEmailHtml,
  buildInvoiceEmailText,
  buildInvoicePdf,
  invoiceEmailSubject,
  invoicePdfFilename,
} from "./document";
import { MCUBED_AR_FROM, MCUBED_AR_REPLY_TO, emailIdempotencyKey, type InvoiceDoc } from "./types";

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

export function resendConfigured(env: NodeJS.Dict<string> = process.env) {
  return !!(env.RESEND_API_KEY || "").trim() && !!(env.RESEND_FROM || "").trim();
}

async function readJson(res: Response) {
  return res.json().catch(function () {
    return {};
  });
}

export async function sendInvoiceEmail(opts: {
  invoice: InvoiceDoc;
  toEmail: string;
  env?: NodeJS.Dict<string>;
  fetchImpl?: FetchLike;
  pdf?: Buffer;
}) {
  const env = opts.env || process.env;
  const key = (env.RESEND_API_KEY || "").trim();
  if (!key) throw new Error("RESEND_API_KEY is not set");
  if (!(env.RESEND_FROM || "").trim()) throw new Error("RESEND_FROM is not set");
  const to = String(opts.toEmail || "").trim();
  if (!to) throw new Error("No recipients");
  const pdf = opts.pdf || buildInvoicePdf(opts.invoice);
  const fetchImpl = opts.fetchImpl || fetch;
  const res = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
      "Idempotency-Key": emailIdempotencyKey(opts.invoice.id),
    },
    body: JSON.stringify({
      from: MCUBED_AR_FROM,
      reply_to: MCUBED_AR_REPLY_TO,
      to: [to],
      subject: invoiceEmailSubject(opts.invoice),
      html: buildInvoiceEmailHtml(opts.invoice),
      text: buildInvoiceEmailText(opts.invoice),
      attachments: [
        {
          filename: invoicePdfFilename(opts.invoice),
          content: pdf.toString("base64"),
          content_type: "application/pdf",
        },
      ],
    }),
  });
  const data = (await readJson(res)) as { id?: string; message?: string; error?: unknown };
  if (!res.ok) {
    const msg = (data && (data.message || data.error)) || "Resend request failed (" + String(res.status) + ")";
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  return { resendId: String((data && data.id) || "").trim(), raw: data };
}

export async function fetchResendLastEvent(opts: {
  resendId: string;
  env?: NodeJS.Dict<string>;
  fetchImpl?: FetchLike;
}) {
  const env = opts.env || process.env;
  const key = (env.RESEND_API_KEY || "").trim();
  if (!key) throw new Error("RESEND_API_KEY is not set");
  const id = String(opts.resendId || "").trim();
  if (!id) throw new Error("resend_id is required");
  const fetchImpl = opts.fetchImpl || fetch;
  const res = await fetchImpl("https://api.resend.com/emails/" + encodeURIComponent(id), {
    method: "GET",
    headers: {
      Authorization: "Bearer " + key,
    },
  });
  const data = (await readJson(res)) as { last_event?: string; lastEvent?: string; message?: string };
  if (!res.ok) {
    const msg = (data && data.message) || "Resend retrieve failed (" + String(res.status) + ")";
    throw new Error(msg);
  }
  const last = String((data && (data.last_event || data.lastEvent)) || "").trim();
  return { lastEvent: last || null, raw: data };
}
