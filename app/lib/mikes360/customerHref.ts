/**
 * Reusable Customer 360 deep links for Collections, Letters, and other products.
 *
 * Existing Mike's 360 customer page (do not invent a second route):
 *   path:  `/mikes-360/customer`
 *   query: `customer` — customer number / cust_num
 *
 * The 360 page reads `searchParams.get("customer")`. The API reads the same
 * param (`GET /api/mikes-360/customer?customer=`).
 *
 * Collections Task List: pass CollectionTask.customerKey (cust_num).
 *   customer360Href({ customerKey: task.customerKey })
 *   → "/mikes-360/customer?customer=1001"
 *
 * CollectionTask.id is `cust:<customerKey>` — an internal task id, not the 360
 * query value. If only `id` is provided, the `cust:` prefix is stripped.
 *
 * Letters: pass LetterInvoice.customerId (same cust_num):
 *   customer360Href({ customerId: invoice.customerId })
 */

export const MIKES_360_CUSTOMER_HREF = "/mikes-360/customer";

/** Query param `/mikes-360/customer` already expects. */
export const MIKES_360_CUSTOMER_QUERY_PARAM = "customer";

export type Customer360HrefInput = {
  /** CollectionTask.customerKey / open-AR cust_num. Preferred. */
  customerKey?: string | null;
  /** Same identity as customerKey; matches the 360 page param name. */
  customer?: string | null;
  /** LetterInvoice.customerId / assign payload customerId. */
  customerId?: string | null;
  /** CollectionTask.id (`cust:<key>`). Prefix is stripped if used as fallback. */
  id?: string | null;
};

function firstText(values: Array<string | null | undefined>): string {
  for (let i = 0; i < values.length; i++) {
    const text = String(values[i] == null ? "" : values[i]).trim();
    if (text) return text;
  }
  return "";
}

function stripCustPrefix(value: string): string {
  if (/^cust:/i.test(value)) return value.slice(5).trim();
  return value;
}

/** Resolved customer number for the `customer` query param, or "" if none. */
export function customer360Id(input?: Customer360HrefInput | string | null): string {
  if (input == null) return "";
  const raw =
    typeof input === "string"
      ? input
      : firstText([input.customerKey, input.customer, input.customerId, input.id]);
  const id = stripCustPrefix(String(raw || "").trim());
  if (!id) return "";
  if (id.toLowerCase() === "unknown") return "";
  return id;
}

/**
 * Build `/mikes-360/customer?customer=<id>` from a Collections/Letters customer
 * identity. Empty or unknown ids return the chooser URL with no query.
 */
export function customer360Href(input?: Customer360HrefInput | string | null): string {
  const id = customer360Id(input);
  if (!id) return MIKES_360_CUSTOMER_HREF;
  return (
    MIKES_360_CUSTOMER_HREF +
    "?" +
    MIKES_360_CUSTOMER_QUERY_PARAM +
    "=" +
    encodeURIComponent(id)
  );
}
