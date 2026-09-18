export type OpenCrmMeetingPrepOpts = {
  accountId: string;
  accountName?: string;
  opportunityName?: string;
  followUpAt?: string;
  salesman?: string;
};

export function openCrmMeetingPrep(opts: OpenCrmMeetingPrepOpts) {
  if (typeof window === "undefined") return;
  const accountId = String((opts && opts.accountId) || "").trim();
  if (!accountId) return;
  window.dispatchEvent(
    new CustomEvent("mcubed:crm-meeting-prep", {
      detail: {
        accountId: accountId,
        accountName: String((opts && opts.accountName) || "").trim(),
        opportunityName: String((opts && opts.opportunityName) || "").trim(),
        followUpAt: String((opts && opts.followUpAt) || "").trim(),
        salesman: String((opts && opts.salesman) || "").trim(),
      },
    })
  );
}
