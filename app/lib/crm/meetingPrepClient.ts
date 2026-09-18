/**
 * Client fetch for the server-assembled meeting Brief.
 * Fail-soft: empty/error sources stay on the payload.
 */

import { crmAccountMeetingPrepApiHref } from "./accountsRoutes";
import { sanitizeMeetingPrepContext, type CrmMeetingPrepContext } from "./meetingPrep";

export { CRM_MEETING_PREP_CHIP_LABEL, CRM_MEETING_PREP_QUESTION } from "./meetingPrep";
export { openCrmMeetingPrep } from "./meetingPrepOpen";

export async function fetchCrmMeetingPrepContext(opts: {
  accountId: string;
  opportunityName?: string | null;
  followUpAt?: string | null;
  salesman?: string | null;
}): Promise<CrmMeetingPrepContext> {
  const id = String((opts && opts.accountId) || "").trim();
  const params = new URLSearchParams();
  if (opts && opts.opportunityName) params.set("opportunityName", String(opts.opportunityName));
  if (opts && opts.followUpAt) params.set("followUpAt", String(opts.followUpAt));
  if (opts && opts.salesman) params.set("salesman", String(opts.salesman));
  const qs = params.toString();
  const url = crmAccountMeetingPrepApiHref(id) + (qs ? "?" + qs : "");
  const res = await fetch(url, { cache: "no-store" });
  const data = await res.json().catch(function () {
    return {};
  });
  if (!res.ok) {
    throw new Error(String((data && data.error) || "Failed to prep this meeting"));
  }
  const context = sanitizeMeetingPrepContext(data);
  if (!context) throw new Error("Meeting Brief was empty");
  return context;
}
