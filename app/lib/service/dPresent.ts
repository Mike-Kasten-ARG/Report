/**
 * Customer-facing estimate load. A draft must POST .../present (price lock)
 * before any option totals are returned to the present/print UI.
 */

import type { CompanySettings, EstimateDetailDto } from "./dView";

export type PresentedEstimateLoad = {
  estimate: EstimateDetailDto;
  settings: CompanySettings;
};

export type FetchLike = (
  input: string,
  init?: { method?: string }
) => Promise<{
  ok: boolean;
  json: () => Promise<unknown>;
}>;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

export async function loadEstimateForCustomer(
  id: string,
  fetcher: FetchLike = fetch as FetchLike
): Promise<PresentedEstimateLoad> {
  const getRes = await fetcher("/api/service/estimates/" + encodeURIComponent(id) + "?view=present");
  const getBody = asRecord(await getRes.json());
  if (!getRes.ok || !getBody.estimate) {
    throw new Error(String(getBody.error || "Could not load estimate"));
  }
  const estimate = getBody.estimate as EstimateDetailDto;
  const settings = getBody.settings as CompanySettings;
  if (estimate.status !== "draft") {
    return { estimate: estimate, settings: settings };
  }
  const postRes = await fetcher("/api/service/estimates/" + encodeURIComponent(id) + "/present", {
    method: "POST",
  });
  const postBody = asRecord(await postRes.json());
  if (!postRes.ok || !postBody.estimate) {
    throw new Error(String(postBody.error || "Could not lock prices"));
  }
  return { estimate: postBody.estimate as EstimateDetailDto, settings: settings };
}
