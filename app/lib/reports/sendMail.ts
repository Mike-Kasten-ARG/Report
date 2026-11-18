import { AUDIT_ACTIONS, writeAuditEvent } from "../audit";
import { loggedGenericError } from "../http/publicErrorMessage";
import {
  FAIL_CLOSED_INTERNAL_BRIEF_ACTOR,
  internalBriefActorForOwner,
  type InternalBriefActor,
  type InternalBriefOwnerActor,
} from "../auth/sessionTenant";
import { absoluteAppHref } from "../briefing/appUrl";
import { mailerConfigured, sendBriefEmail } from "../briefing/mailer";
import { todayLabel, todayStamp } from "./format";
import { emptyReportFilters, renderLiveReport } from "./render";
import {
  getReportSchedule,
  isReportScheduleDue,
  listEnabledReportJobs,
  recordReportSend,
  type ScheduledReportJob,
} from "./schedule";
import { getReport } from "./schema";
import type { ReportDoc, ReportFilters, ReportSchedule } from "./types";

function esc(value: unknown) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function reportHref(reportId: string) {
  return absoluteAppHref("/mikes-report-builder/" + reportId + "/preview");
}

function safeName(name: string) {
  const cleaned = String(name || "report")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return (cleaned || "report").slice(0, 60);
}

function composeMail(opts: { name: string; reportId: string; asOf: string; attachPdf: boolean; attachCsv: boolean }) {
  const href = reportHref(opts.reportId);
  const subject = opts.name + " · " + opts.asOf;
  const html =
    "<p>Your scheduled report <strong>" +
    esc(opts.name) +
    "</strong> was rerun against live tenant data (" +
    esc(opts.asOf) +
    ").</p>" +
    "<p><a href=\"" +
    esc(href) +
    "\">Open on screen</a> to view the interactive preview.</p>" +
    "<p>" +
    (opts.attachPdf ? "PDF attached." : "PDF not attached.") +
    " " +
    (opts.attachCsv ? "CSV data attached." : "") +
    "</p>";
  const text =
    "Your scheduled report " +
    opts.name +
    " was rerun against live tenant data (" +
    opts.asOf +
    ").\n\nOpen on screen: " +
    href;
  return { subject: subject, html: html, text: text };
}

export async function sendSavedReportMail(opts: {
  request: Request;
  tenantId: string;
  companyTag: string;
  reportId: string;
  name: string;
  doc: ReportDoc;
  schedule: ReportSchedule;
  createdBy?: string | null;
  ownerUsername?: string | null;
  filters?: ReportFilters;
  force?: boolean;
  isTest?: boolean;
  salesmanActor?: InternalBriefActor | null;
}) {
  const filters = opts.filters || emptyReportFilters();
  const now = new Date();
  const due = isReportScheduleDue(opts.schedule, now);
  if (!opts.force && !due.due) {
    return {
      sent: false,
      skipped: due.reason,
      localDate: due.clock.localDate,
      localTime: due.clock.hhmm,
      reportId: opts.reportId,
      tenantId: opts.tenantId,
    };
  }

  if (!opts.schedule.recipients.length) {
    const err = "No recipients configured";
    await recordReportSend({
      reportId: opts.reportId,
      tenantId: opts.tenantId,
      localDate: due.clock.localDate,
      recipients: [],
      subject: opts.name,
      ok: false,
      error: err,
      isTest: !!opts.isTest,
      updateLastSent: false,
    });
    return { sent: false, skipped: "no_recipients", error: err, reportId: opts.reportId, tenantId: opts.tenantId };
  }

  let salesmanActor: InternalBriefActor | null = opts.salesmanActor || null;
  if (!salesmanActor) {
    const owner: InternalBriefOwnerActor = await internalBriefActorForOwner({
      userId: opts.createdBy,
      tenantId: opts.tenantId,
    });
    if (!owner.ok) {
      await recordReportSend({
        reportId: opts.reportId,
        tenantId: opts.tenantId,
        localDate: due.clock.localDate,
        recipients: opts.schedule.recipients,
        subject: opts.name,
        ok: false,
        error: owner.error,
        isTest: !!opts.isTest,
        updateLastSent: false,
      });
      return { sent: false, error: owner.error, reportId: opts.reportId, tenantId: opts.tenantId };
    }
    salesmanActor = owner.actor;
  }

  if (!mailerConfigured()) {
    const err = "RESEND_API_KEY is not set";
    await recordReportSend({
      reportId: opts.reportId,
      tenantId: opts.tenantId,
      localDate: due.clock.localDate,
      recipients: opts.schedule.recipients,
      subject: opts.name,
      ok: false,
      error: err,
      isTest: !!opts.isTest,
      updateLastSent: false,
    });
    return { sent: false, skipped: "mailer_unconfigured", error: err, reportId: opts.reportId, tenantId: opts.tenantId };
  }
  const live = await renderLiveReport({
    doc: opts.doc,
    request: opts.request,
    companyTag: opts.companyTag,
    filters: filters,
    internal: true,
    salesmanActor: salesmanActor || FAIL_CLOSED_INTERNAL_BRIEF_ACTOR,
  });
  const asOfIso = todayStamp();
  const asOf = todayLabel();
  const stamp = safeName(opts.name) + "-" + asOfIso;
  const composed = composeMail({
    name: opts.name,
    reportId: opts.reportId,
    asOf: asOf,
    attachPdf: opts.schedule.attachPdf,
    attachCsv: opts.schedule.attachCsv,
  });
  const attachments = [];
  if (opts.schedule.attachPdf !== false) {
    attachments.push({
      filename: stamp + ".pdf",
      content: live.pdf,
      contentType: "application/pdf",
    });
  }
  if (opts.schedule.attachCsv) {
    attachments.push({
      filename: stamp + ".csv",
      content: Buffer.from(live.csv, "utf8"),
      contentType: "text/csv; charset=utf-8",
    });
  }

  try {
    await sendBriefEmail({
      to: opts.schedule.recipients,
      subject: composed.subject,
      html: composed.html,
      text: composed.text,
      attachments: attachments,
    });
    await recordReportSend({
      reportId: opts.reportId,
      tenantId: opts.tenantId,
      localDate: due.clock.localDate,
      recipients: opts.schedule.recipients,
      subject: composed.subject,
      ok: true,
      error: null,
      isTest: !!opts.isTest,
      updateLastSent: !opts.isTest,
    });
    await writeAuditEvent({
      request: opts.request,
      tenantId: opts.tenantId,
      actorUserId: opts.createdBy || null,
      actorUsername: opts.isTest ? opts.ownerUsername || null : "cron",
      action: AUDIT_ACTIONS.REPORT_EMAIL_SEND,
      entityType: "report",
      entityId: opts.reportId,
      summary: (opts.isTest ? "Test emailed " : "Emailed ") + opts.name,
      after: {
        recipients: opts.schedule.recipients,
        attachPdf: opts.schedule.attachPdf !== false,
        attachCsv: !!opts.schedule.attachCsv,
        test: !!opts.isTest,
      },
    });
    return {
      sent: true,
      subject: composed.subject,
      recipients: opts.schedule.recipients,
      localDate: due.clock.localDate,
      test: !!opts.isTest,
      reportId: opts.reportId,
      tenantId: opts.tenantId,
    };
  } catch (e: any) {
    const err = loggedGenericError(e, "Send failed", "cron/report-mail");
    await recordReportSend({
      reportId: opts.reportId,
      tenantId: opts.tenantId,
      localDate: due.clock.localDate,
      recipients: opts.schedule.recipients,
      subject: composed.subject,
      ok: false,
      error: err,
      isTest: !!opts.isTest,
      updateLastSent: false,
    });
    return { sent: false, error: err, subject: composed.subject, reportId: opts.reportId, tenantId: opts.tenantId };
  }
}

export async function sendTestReportMail(opts: {
  request: Request;
  tenantId: string;
  companyTag: string;
  reportId: string;
  userId: string;
  ownerUsername?: string | null;
  filters?: ReportFilters;
  salesmanActor?: InternalBriefActor | null;
}) {
  const report = await getReport(opts.tenantId, opts.reportId, opts.userId, { forWrite: true });
  if (!report) return { ok: false as const, status: 403 as const, error: "Only the owner can email this report" };
  const schedule = await getReportSchedule(opts.tenantId, opts.reportId, opts.userId);
  if (!schedule) return { ok: false as const, status: 404 as const, error: "Report not found" };
  const owner = await internalBriefActorForOwner({
    userId: opts.userId,
    tenantId: opts.tenantId,
  });
  if (!owner.ok) return { ok: false as const, status: 403 as const, error: owner.error };
  const result = await sendSavedReportMail({
    request: opts.request,
    tenantId: opts.tenantId,
    companyTag: opts.companyTag,
    reportId: report.id,
    name: report.name,
    doc: report.doc,
    schedule: schedule,
    createdBy: report.createdBy,
    ownerUsername: opts.ownerUsername || report.ownerUsername,
    filters: opts.filters,
    force: true,
    isTest: true,
    salesmanActor: opts.salesmanActor || owner.actor,
  });
  return { ok: true as const, result: result };
}

export async function runScheduledReportMail(opts: { request: Request }) {
  const jobs = await listEnabledReportJobs();
  const results: any[] = [];
  for (let i = 0; i < jobs.length; i++) {
    const job: ScheduledReportJob = jobs[i];
    try {
      const result = await sendSavedReportMail({
        request: opts.request,
        tenantId: job.tenantId,
        companyTag: job.companyTag,
        reportId: job.reportId,
        name: job.name,
        doc: job.doc,
        schedule: job.schedule,
        createdBy: job.createdBy,
        ownerUsername: job.ownerUsername,
        force: false,
        isTest: false,
      });
      results.push(result);
    } catch (e: any) {
      results.push({
        sent: false,
        error: loggedGenericError(e, "Report mail failed", "cron/report-mail"),
        reportId: job.reportId,
        tenantId: job.tenantId,
      });
    }
  }
  return { jobCount: jobs.length, results: results };
}
