import { COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR } from "../auth/sessionTenant";
import { loggedGenericError } from "../http/publicErrorMessage";
import { composeMorningBrief } from "./compose";
import { mailerConfigured, sendBriefEmail } from "./mailer";
import {
  getBriefingSettings,
  isBriefDue,
  listBriefingTenantSettings,
  recordBriefSend,
  requireTenantUuid,
} from "./settings";
import type { BriefingSettings } from "./types";

export type RunBriefOptions = {
  request: Request;
  tenantId: string;
  companyTag: string;
  force?: boolean;
  isTest?: boolean;
  settings?: BriefingSettings;
};

export async function runMorningBrief(opts: RunBriefOptions) {
  const tenantId = requireTenantUuid(opts.tenantId);
  const companyTag = String(opts.companyTag || "").trim();
  if (!companyTag) {
    throw new Error("Select a tenant");
  }
  const settings: BriefingSettings = opts.settings || (await getBriefingSettings(tenantId));
  const now = new Date();
  const due = isBriefDue(settings, now);

  if (!opts.force) {
    if (!due.due) {
      return {
        sent: false,
        skipped: due.reason,
        localDate: due.clock.localDate,
        localTime: due.clock.hhmm,
        tenantId: tenantId,
        companyTag: companyTag,
      };
    }
  }

  if (!settings.recipients.length) {
    const err = "No recipients configured";
    await recordBriefSend({
      tenantId: tenantId,
      localDate: due.clock.localDate,
      recipients: [],
      subject: "Morning Brief",
      ok: false,
      error: err,
      isTest: !!opts.isTest,
      updateLastSent: false,
    });
    return {
      sent: false,
      skipped: "no_recipients",
      error: err,
      localDate: due.clock.localDate,
      tenantId: tenantId,
      companyTag: companyTag,
    };
  }

  if (!mailerConfigured()) {
    const err = "RESEND_API_KEY is not set";
    await recordBriefSend({
      tenantId: tenantId,
      localDate: due.clock.localDate,
      recipients: settings.recipients,
      subject: "Morning Brief",
      ok: false,
      error: err,
      isTest: !!opts.isTest,
      updateLastSent: false,
    });
    return {
      sent: false,
      skipped: "mailer_unconfigured",
      error: err,
      localDate: due.clock.localDate,
      tenantId: tenantId,
      companyTag: companyTag,
    };
  }

  const composed = await composeMorningBrief({
    request: opts.request,
    selectedScorecardIds: settings.selectedScorecardIds,
    companyTag: companyTag,
    tenantId: tenantId,
    customBriefEnabled: settings.customBriefEnabled,
    customBriefPromptIds: settings.customBriefPromptIds,
    customBriefUserId: settings.customBriefUserId,
    salesmanActor: COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR,
  });

  try {
    await sendBriefEmail({
      to: settings.recipients,
      subject: composed.subject,
      html: composed.html,
      text: composed.text,
    });
    await recordBriefSend({
      tenantId: tenantId,
      localDate: due.clock.localDate,
      recipients: settings.recipients,
      subject: composed.subject,
      ok: true,
      error: null,
      isTest: !!opts.isTest,
      updateLastSent: !opts.isTest,
    });
    return {
      sent: true,
      subject: composed.subject,
      asOf: composed.asOf,
      recipients: settings.recipients,
      scorecardCount: composed.sections.length,
      localDate: due.clock.localDate,
      test: !!opts.isTest,
      tenantId: tenantId,
      companyTag: companyTag,
    };
  } catch (e: any) {
    const err = loggedGenericError(e, "Send failed", "cron/morning-brief");
    await recordBriefSend({
      tenantId: tenantId,
      localDate: due.clock.localDate,
      recipients: settings.recipients,
      subject: composed.subject,
      ok: false,
      error: err,
      isTest: !!opts.isTest,
      updateLastSent: false,
    });
    return {
      sent: false,
      error: err,
      subject: composed.subject,
      localDate: due.clock.localDate,
      tenantId: tenantId,
      companyTag: companyTag,
    };
  }
}

export async function runScheduledMorningBriefs(opts: { request: Request }) {
  const rows = await listBriefingTenantSettings();
  const results: any[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    try {
      const result = await runMorningBrief({
        request: opts.request,
        tenantId: row.tenantId,
        companyTag: row.companyTag,
        force: false,
        isTest: false,
        settings: row,
      });
      results.push(result);
    } catch (e: any) {
      results.push({
        sent: false,
        error: loggedGenericError(e, "Morning brief failed", "cron/morning-brief"),
        tenantId: row.tenantId,
        companyTag: row.companyTag,
      });
    }
  }
  return { tenantCount: rows.length, results: results };
}
