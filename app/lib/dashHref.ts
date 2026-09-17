// @ts-nocheck

function setParam(params, key, value) {
  if (value == null) return;
  const text = String(value).trim();
  if (!text || text === "all") return;
  params.set(key, text);
}

/** Keep year / month / salesman / branch / productLine / priceGroup (and entity ids when present) on links into other dashes. */
export function dashHref(path, filters, extra) {
  const params = new URLSearchParams();
  if (filters) {
    setParam(params, "year", filters.year);
    setParam(params, "month", filters.month);
    setParam(params, "salesman", filters.salesman);
    setParam(params, "branch", filters.branch);
    setParam(params, "productLine", filters.productLine);
    setParam(params, "priceGroup", filters.priceGroup);
    setParam(params, "customer", filters.customer);
    setParam(params, "vendor", filters.vendor);
    setParam(params, "product", filters.product);
  }
  if (extra) {
    const keys = Object.keys(extra);
    for (let i = 0; i < keys.length; i++) setParam(params, keys[i], extra[keys[i]]);
  }
  const qs = params.toString();
  return qs ? path + "?" + qs : path;
}
