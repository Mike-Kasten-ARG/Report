import { formatJobNumber } from "../../../lib/service/jobsModel";

/** Only `?created=1` may produce a toast. Any other query value is ignored. */
export function createdToastText(
  param: string | undefined | null,
  job?: { number?: number } | null
): string | null {
  if (param !== "1") return null;
  const n = job && typeof job.number === "number" && Number.isFinite(job.number) ? job.number : null;
  if (n == null) return "Job created.";
  return "Job " + formatJobNumber(n) + " created";
}
