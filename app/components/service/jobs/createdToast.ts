import { formatJobNumber } from "../../../lib/service/jobsModel";

/** Only `?created=1` may produce a toast. Any other query value is ignored. */
export function createdToastText(
  param: string | undefined | null,
  job?: { number?: number } | null
): string | null {
  if (param !== "1") return null;
  const n = job && typeof job.number === "number" && Number.isFinite(job.number) ? job.number : null;
  if (n == null) return "Job created.";
  return "Job " + formatJobNumber(n) + " created.";
}

/** Jobs list navigates here after create so JobDetailClient can toast. */
export function createdJobHref(href: string): string {
  const join = href.indexOf("?") >= 0 ? "&" : "?";
  return href + join + "created=1";
}

export type CreatedToastDecision = {
  toast: string | null;
  stripCreatedParam: boolean;
  waitForLoad: boolean;
};

/**
 * JobDetailClient toast wiring: `?created=1` toasts only for a loaded job,
 * strips any other value with no toast, and never toasts a missing job.
 */
export function createdToastDecision(opts: {
  created?: string | null;
  loading: boolean;
  notFound: boolean;
  job?: { number?: number } | null;
}): CreatedToastDecision {
  if (!opts.created) {
    return { toast: null, stripCreatedParam: false, waitForLoad: false };
  }
  if (opts.created !== "1") {
    return { toast: null, stripCreatedParam: true, waitForLoad: false };
  }
  if (opts.loading) {
    return { toast: null, stripCreatedParam: false, waitForLoad: true };
  }
  const toast = !opts.notFound && opts.job ? createdToastText("1", opts.job) : null;
  return { toast: toast, stripCreatedParam: true, waitForLoad: false };
}
