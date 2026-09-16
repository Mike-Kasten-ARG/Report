export function mailerConfigured() {
  return !!(process.env.RESEND_API_KEY || "").trim();
}

export function mailerFromAddress() {
  return (process.env.RESEND_FROM || process.env.EMAIL_FROM || "").trim();
}

export type MailAttachment = {
  filename: string;
  content: Buffer | Uint8Array;
  contentType?: string;
};

export async function sendBriefEmail(opts: {
  to: string[];
  subject: string;
  html: string;
  text: string;
  attachments?: MailAttachment[];
}) {
  const key = (process.env.RESEND_API_KEY || "").trim();
  if (!key) {
    throw new Error("RESEND_API_KEY is not set");
  }
  const from = mailerFromAddress();
  if (!from) {
    throw new Error("RESEND_FROM is not set");
  }
  if (!opts.to.length) {
    throw new Error("No recipients");
  }
  const attachments = (opts.attachments || []).map(function (file) {
    return {
      filename: file.filename,
      content: Buffer.from(file.content).toString("base64"),
      content_type: file.contentType || undefined,
    };
  });
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: from,
      to: opts.to,
      subject: opts.subject,
      html: opts.html,
      text: opts.text,
      attachments: attachments.length ? attachments : undefined,
    }),
  });
  const data = await res.json().catch(function () {
    return {};
  });
  if (!res.ok) {
    const msg =
      (data && (data.message || data.error)) ||
      "Resend request failed (" + String(res.status) + ")";
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  return data;
}
