import { runAskQuestion } from "../ask/run";
import { isPredictMode } from "../askSaved/normalize";
import { AUDIT_ACTIONS, writeAuditEvent } from "../audit";
import {
  internalBriefActorForOwner,
  internalBriefRequest,
  requireApiTenant,
  sessionMayAccessOwnedTenant,
  type InternalBriefActor,
  type InternalBriefOwnerActor,
} from "../auth/sessionTenant";
import { loggedGenericError } from "../http/publicErrorMessage";
import { absoluteAppHref } from "../briefing/appUrl";
import { mailerConfigured, sendBriefEmail } from "../briefing/mailer";
import { isAskScheduleDue, mergeRecipients } from "./normalize";
import {
  getOwnedAskScheduleJob,
  listEnabledAskScheduleJobs,
  recordAskScheduleSend,
  type ScheduledAskJob,
} from "./store";
import type { AskSchedule } from "./types";

function esc(value: unknown) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function paragraphsHtml(text: string) {
  const raw = String(text || "").replace(/\r\n/g, "\n").trim();
  if (!raw) return "<p style=\"color:#9e8fb8;\">Mike did not return an answer.</p>";
  const parts = raw.split(/\n{2,}/);
  const html: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    html.push(
      "<p style=\"margin:0 0 12px 0;color:#ffffff;font-size:14px;line-height:1.55;white-space:pre-wrap;\">" +
        esc(parts[i]) +
        "</p>"
    );
  }
  return html.join("");
}

function composeMail(opts: {
  name: string;
  prompt: string;
  answer: string;
  asOf: string;
  sources: { label: string; href?: string }[];
  predict: boolean;
}) {
  const href = absoluteAppHref("/");
  const subject = opts.name + " · Ask Mike · " + opts.asOf;
  const sourceLines: string[] = [];
  for (let i = 0; i < opts.sources.length; i++) {
    const src = opts.sources[i];
    const link = src.href ? absoluteAppHref(src.href) : "";
    sourceLines.push(
      "<li style=\"margin:0 0 6px 0;\">" +
        (link
          ? "<a href=\"" + esc(link) + "\" style=\"color:#1E90FF;\">" + esc(src.label) + "</a>"
          : esc(src.label)) +
        "</li>"
    );
  }
  const html =
    "<!doctype html><html><body style=\"margin:0;background:#140f1c;color:#ffffff;font-family:Arial,sans-serif;\">" +
    "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background:#140f1c;\">" +
    "<tr><td style=\"padding:24px;\">" +
    "<table role=\"presentation\" width=\"560\" cellpadding=\"0\" cellspacing=\"0\" style=\"max-width:560px;margin:0 auto;\">" +
    "<tr><td style=\"color:#1E90FF;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;font-weight:700;\">Ask Mike</td></tr>" +
    "<tr><td style=\"padding-top:8px;color:#ffffff;font-size:20px;font-weight:700;\">" +
    esc(opts.name) +
    (opts.predict ? " <span style=\"color:#1E90FF;font-size:12px;\">Predict</span>" : "") +
    "</td></tr>" +
    "<tr><td style=\"padding-top:6px;color:#9e8fb8;font-size:12px;\">Live tenant data · " +
    esc(opts.asOf) +
    " · America/New_York</td></tr>" +
    "<tr><td style=\"padding-top:16px;color:#9e8fb8;font-size:12px;\">Prompt</td></tr>" +
    "<tr><td style=\"padding-top:4px;color:#ffffff;font-size:13px;line-height:1.45;white-space:pre-wrap;\">" +
    esc(opts.prompt) +
    "</td></tr>" +
    "<tr><td style=\"padding-top:16px;background:#231a30;border:1px solid #2d2240;border-radius:8px;\">" +
    "<div style=\"padding:16px;\">" +
    "<div style=\"font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#1E90FF;font-weight:700;margin-bottom:10px;\">Mike's answer</div>" +
    paragraphsHtml(opts.answer) +
    "</div></td></tr>" +
    (sourceLines.length
      ? "<tr><td style=\"padding-top:16px;color:#9e8fb8;font-size:12px;\">Sources</td></tr>" +
        "<tr><td><ul style=\"margin:8px 0 0 16px;padding:0;color:#ffffff;font-size:13px;\">" +
        sourceLines.join("") +
        "</ul></td></tr>"
      : "") +
    "<tr><td style=\"padding-top:20px;\"><a href=\"" +
    esc(href) +
    "\" style=\"display:inline-block;background:#1E90FF;color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;padding:10px 14px;border-radius:6px;\">Open Ask Mike →</a></td></tr>" +
    "<tr><td style=\"padding-top:20px;color:#9e8fb8;font-size:11px;\">Ask Mike BI · scheduled Ask Mike</td></tr>" +
    "</table></td></tr></table></body></html>";
  const text =
    "Ask Mike · " +
    opts.name +
    "\nLive tenant data · " +
    opts.asOf +
    " · America/New_York\n\nPrompt:\n" +
    opts.prompt +
    "\n\nMike's answer:\n" +
    opts.answer +
    "\n\nOpen Ask Mike: " +
    href;
  return { subject: subject, html: html, text: text };
}

function asOfStamp(now: Date) {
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

export async function sendAskScheduleMail(opts: {
  request: Request;
  job: ScheduledAskJob | (AskSchedule & { companyTag: string });
  ownerUsername?: string | null;
  force?: boolean;
  isTest?: boolean;
  salesmanActor?: InternalBriefActor | null;
}) {
  const job = opts.job;
  const now = new Date();
  const due = isAskScheduleDue({
    enabled: job.enabled,
    cadence: job.cadence,
    sendTime: job.sendTime,
    timezone: job.timezone,
    lastSentLocalDate: job.lastSentLocalDate,
    now: now,
  });
  if (!opts.force && !due.due) {
    return {
      sent: false,
      skipped: due.reason,
      localDate: due.clock.localDate,
      localTime: due.clock.hhmm,
      scheduleId: job.id,
      tenantId: job.tenantId,
    };
  }

  const recipients = mergeRecipients(job.ownerEmail, job.extraRecipients);
  if (!recipients.length) {
    const err = "No recipients configured";
    await recordAskScheduleSend({
      scheduleId: job.id,
      tenantId: job.tenantId,
      localDate: due.clock.localDate,
      recipients: [],
      subject: job.promptName,
      ok: false,
      error: err,
      isTest: !!opts.isTest,
      updateLastSent: false,
    });
    return { sent: false, skipped: "no_recipients", error: err, scheduleId: job.id, tenantId: job.tenantId };
  }

  let salesmanActor: InternalBriefActor | null = opts.salesmanActor || null;
  if (!salesmanActor) {
    const owner: InternalBriefOwnerActor = await internalBriefActorForOwner({
      userId: job.userId,
      tenantId: job.tenantId,
    });
    if (!owner.ok) {
      await recordAskScheduleSend({
        scheduleId: job.id,
        tenantId: job.tenantId,
        localDate: due.clock.localDate,
        recipients: recipients,
        subject: job.promptName,
        ok: false,
        error: owner.error,
        isTest: !!opts.isTest,
        updateLastSent: false,
      });
      return { sent: false, error: owner.error, scheduleId: job.id, tenantId: job.tenantId };
    }
    salesmanActor = owner.actor;
  }

  if (!mailerConfigured()) {
    const err = "RESEND_API_KEY is not set";
    await recordAskScheduleSend({
      scheduleId: job.id,
      tenantId: job.tenantId,
      localDate: due.clock.localDate,
      recipients: recipients,
      subject: job.promptName,
      ok: false,
      error: err,
      isTest: !!opts.isTest,
      updateLastSent: false,
    });
    return {
      sent: false,
      skipped: "mailer_unconfigured",
      error: err,
      scheduleId: job.id,
      tenantId: job.tenantId,
    };
  }
  const toolRequest = internalBriefRequest(opts.request, "/api/ask", job.companyTag, salesmanActor);
  const scoped = await requireApiTenant(toolRequest);
  if (!scoped.ok) {
    const err = "Forbidden";
    await recordAskScheduleSend({
      scheduleId: job.id,
      tenantId: job.tenantId,
      localDate: due.clock.localDate,
      recipients: recipients,
      subject: job.promptName,
      ok: false,
      error: err,
      isTest: !!opts.isTest,
      updateLastSent: false,
    });
    return { sent: false, error: err, scheduleId: job.id, tenantId: job.tenantId };
  }
  const asked = await runAskQuestion({
    request: toolRequest,
    companyTag: job.companyTag,
    question: job.prompt,
    predict: isPredictMode(job.mode),
    allowedTabs: null,
    isMaster: scoped.salesmanScope.userType === "master",
    tenantId: job.tenantId,
    salesmanScope: scoped.salesmanScope,
    briefOwnerUserId: job.userId,
  });
  if (!asked.ok) {
    await recordAskScheduleSend({
      scheduleId: job.id,
      tenantId: job.tenantId,
      localDate: due.clock.localDate,
      recipients: recipients,
      subject: job.promptName,
      ok: false,
      error: asked.error,
      isTest: !!opts.isTest,
      updateLastSent: false,
    });
    return {
      sent: false,
      error: asked.error,
      scheduleId: job.id,
      tenantId: job.tenantId,
    };
  }

  const composed = composeMail({
    name: job.promptName,
    prompt: job.prompt,
    answer: asked.answer,
    asOf: asOfStamp(now),
    sources: asked.sources,
    predict: isPredictMode(job.mode),
  });

  try {
    await sendBriefEmail({
      to: recipients,
      subject: composed.subject,
      html: composed.html,
      text: composed.text,
    });
    await recordAskScheduleSend({
      scheduleId: job.id,
      tenantId: job.tenantId,
      localDate: due.clock.localDate,
      recipients: recipients,
      subject: composed.subject,
      ok: true,
      error: null,
      isTest: !!opts.isTest,
      updateLastSent: !opts.isTest,
    });
    await writeAuditEvent({
      request: opts.request,
      tenantId: job.tenantId,
      actorUserId: job.userId || null,
      actorUsername: opts.isTest ? opts.ownerUsername || null : "cron",
      action: AUDIT_ACTIONS.ASK_SCHEDULE_SEND,
      entityType: "ask_schedule",
      entityId: job.id,
      summary: (opts.isTest ? "Test emailed Ask Mike " : "Emailed Ask Mike ") + job.promptName,
      after: {
        recipients: recipients,
        savedPromptId: job.savedPromptId,
        test: !!opts.isTest,
      },
    });
    return {
      sent: true,
      subject: composed.subject,
      recipients: recipients,
      localDate: due.clock.localDate,
      test: !!opts.isTest,
      scheduleId: job.id,
      tenantId: job.tenantId,
    };
  } catch (e: any) {
    const err = loggedGenericError(e, "Send failed", "cron/ask-schedules");
    await recordAskScheduleSend({
      scheduleId: job.id,
      tenantId: job.tenantId,
      localDate: due.clock.localDate,
      recipients: recipients,
      subject: composed.subject,
      ok: false,
      error: err,
      isTest: !!opts.isTest,
      updateLastSent: false,
    });
    return { sent: false, error: err, subject: composed.subject, scheduleId: job.id, tenantId: job.tenantId };
  }
}

export async function sendTestAskScheduleMail(opts: {
  request: Request;
  scheduleId: string;
  userId: string;
  ownerUsername?: string | null;
  isMaster?: boolean;
  allowedTenantIds?: string[] | null;
}) {
  const job = await getOwnedAskScheduleJob(opts.userId, opts.scheduleId);
  if (!job) return { ok: false as const, status: 404 as const, error: "Schedule not found" };
  if (
    !sessionMayAccessOwnedTenant({
      isMaster: !!opts.isMaster,
      allowedTenantIds: opts.allowedTenantIds,
      tenantId: job.tenantId,
    })
  ) {
    return { ok: false as const, status: 403 as const, error: "Forbidden" };
  }
  const owner = await internalBriefActorForOwner({ userId: job.userId, tenantId: job.tenantId });
  if (!owner.ok) return { ok: false as const, status: 403 as const, error: owner.error };
  const result = await sendAskScheduleMail({
    request: opts.request,
    job: job,
    ownerUsername: opts.ownerUsername || null,
    force: true,
    isTest: true,
    salesmanActor: owner.actor,
  });
  return { ok: true as const, result: result };
}

export async function runScheduledAskMail(opts: { request: Request }) {
  const jobs = await listEnabledAskScheduleJobs();
  const results: any[] = [];
  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    try {
      const result = await sendAskScheduleMail({
        request: opts.request,
        job: job,
        force: false,
        isTest: false,
      });
      results.push(result);
    } catch (e: any) {
      results.push({
        sent: false,
        error: loggedGenericError(e, "Ask Mike mail failed", "cron/ask-schedules"),
        scheduleId: job.id,
        tenantId: job.tenantId,
      });
    }
  }
  return { jobCount: jobs.length, results: results };
}
