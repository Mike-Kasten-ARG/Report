// @ts-nocheck

export type DashFilters = {
  year?: string | number | null;
  month?: string | number | null;
  salesman?: string | null;
  branch?: string | null;
};

function setParam(params: URLSearchParams, key: string, value: unknown) {
  if (value == null) return;
  const text = String(value).trim();
  if (!text || text === "all") return;
  params.set(key, text);
}

/** Keep year / month / salesman / branch on links into other dashes. */
export function dashHref(
  path: string,
  filters?: DashFilters | null,
  extra?: Record<string, string | number | null | undefined> | null
) {
  const params = new URLSearchParams();
  if (filters) {
    setParam(params, "year", filters.year);
    setParam(params, "month", filters.month);
    setParam(params, "salesman", filters.salesman);
    setParam(params, "branch", filters.branch);
  }
  if (extra) {
    const keys = Object.keys(extra);
    for (let i = 0; i < keys.length; i++) setParam(params, keys[i], extra[keys[i]]);
  }
  const qs = params.toString();
  return qs ? path + "?" + qs : path;
}
