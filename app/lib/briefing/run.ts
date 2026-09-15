import { composeMorningBrief } from "./compose";
import { mailerConfigured, sendBriefEmail } from "./mailer";
import { getBriefingSettings, isBriefDue, recordBriefSend } from "./settings";
import type { BriefingSettings } from "./types";

export type RunBriefOptions = {
  request: Request;
  force?: boolean;
  isTest?: boolean;
};

export async function runMorningBrief(opts: RunBriefOptions) {
  const settings: BriefingSettings = await getBriefingSettings();
  const now = new Date();
  const due = isBriefDue(settings, now);

  if (!opts.force) {
    if (!due.due) {
      return {
        sent: false,
        skipped: due.reason,
        localDate: due.clock.localDate,
        localTime: due.clock.hhmm,
      };
    }
  }

  if (!settings.recipients.length) {
    const err = "No recipients configured";
    await recordBriefSend({
      localDate: due.clock.localDate,
      recipients: [],
      subject: "Morning Brief",
      ok: false,
      error: err,
      isTest: !!opts.isTest,
      updateLastSent: false,
    });
    return { sent: false, skipped: "no_recipients", error: err, localDate: due.clock.localDate };
  }

  if (!mailerConfigured()) {
    const err = "RESEND_API_KEY is not set";
    await recordBriefSend({
      localDate: due.clock.localDate,
      recipients: settings.recipients,
      subject: "Morning Brief",
      ok: false,
      error: err,
      isTest: !!opts.isTest,
      updateLastSent: false,
    });
    return { sent: false, skipped: "mailer_unconfigured", error: err, localDate: due.clock.localDate };
  }

  const composed = await composeMorningBrief({
    request: opts.request,
    selectedScorecardIds: settings.selectedScorecardIds,
  });

  try {
    await sendBriefEmail({
      to: settings.recipients,
      subject: composed.subject,
      html: composed.html,
      text: composed.text,
    });
    await recordBriefSend({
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
    };
  } catch (e: any) {
    const err = e && e.message ? String(e.message) : "Send failed";
    await recordBriefSend({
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
    };
  }
}
