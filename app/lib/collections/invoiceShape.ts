import { parseCollectionsBucket, type CollectionsBucket } from "./buckets";

function num(value: unknown) {
  return Number(value) || 0;
}

export type LetterInvoice = {
  id: string;
  invoiceNum: string;
  customerId: string;
  customerName: string;
  branch: string;
  dueDate: string | null;
  invoiceDate: string | null;
  balance: number;
  bucket: string;
  daysPastDue: number | null;
  status: string;
  tenantTag?: string;
  tenantId?: string;
  tenantLabel?: string;
};

export type LetterCustomer = {
  id: string;
  name: string;
  invoiceCount: number;
  balance: number;
  invoices: LetterInvoice[];
  tenantTag?: string;
  tenantId?: string;
  tenantLabel?: string;
};

export type LetterInvoicesPayload = {
  bucket: CollectionsBucket | null;
  source: string;
  customers: LetterCustomer[];
  invoiceCount: number;
  balance: number;
  truncated?: boolean;
  lite?: boolean;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function textField(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function dateField(value: unknown): string | null {
  const raw = textField(value);
  if (!raw) return null;
  return raw.slice(0, 10);
}

function invoiceFromRow(value: unknown): LetterInvoice | null {
  const row = asRecord(value);
  if (!row) return null;
  const invoiceNum = textField(row.invoiceNum || row.invoice_num || row.invoice);
  const id = textField(row.id || row.invoiceId || row.invoice_id) || invoiceNum;
  if (!id) return null;
  const customerId = textField(row.customerId || row.customer_id || row.custNum || row.cust_num);
  const customerName =
    textField(row.customerName || row.customer_name || row.customer || row.name) || customerId || "Unknown";
  return {
    id: id,
    invoiceNum: invoiceNum || id,
    customerId: customerId || customerName,
    customerName: customerName,
    branch: textField(row.branch),
    dueDate: dateField(row.dueDate || row.due_date),
    invoiceDate: dateField(row.invoiceDate || row.invoice_date || row.invDate || row.inv_date),
    balance: num(row.balance),
    bucket: textField(row.bucket || row.ageBucket || row.age_bucket || row.dueBucket) || "",
    daysPastDue: row.daysPastDue == null && row.days_past_due == null ? null : num(row.daysPastDue || row.days_past_due),
    status: textField(row.status) || "Open",
    tenantTag: textField(row.tenantTag || row.tenant_tag || row.tenant) || undefined,
    tenantId: textField(row.tenantId || row.tenant_id) || undefined,
    tenantLabel: textField(row.tenantLabel || row.tenant_label) || undefined,
  };
}

function customerFromRow(value: unknown): LetterCustomer | null {
  const row = asRecord(value);
  if (!row) return null;
  const nested = Array.isArray(row.invoices) ? row.invoices : Array.isArray(row.rows) ? row.rows : [];
  const invoices: LetterInvoice[] = [];
  for (let i = 0; i < nested.length; i++) {
    const invoice = invoiceFromRow(nested[i]);
    if (invoice) invoices.push(invoice);
  }
  const id = textField(row.id || row.customerId || row.customer_id || row.custNum || row.cust_num);
  const name = textField(row.name || row.customerName || row.customer_name || row.customer) || id;
  if (!id && !name && !invoices.length) return null;
  const customerId = id || (invoices[0] && invoices[0].customerId) || name || "Unknown";
  const customerName = name || (invoices[0] && invoices[0].customerName) || customerId;
  for (let j = 0; j < invoices.length; j++) {
    if (!invoices[j].customerId) invoices[j].customerId = customerId;
    if (!invoices[j].customerName) invoices[j].customerName = customerName;
  }
  let balance = 0;
  for (let k = 0; k < invoices.length; k++) balance += invoices[k].balance;
  if (!invoices.length && row.balance != null) balance = num(row.balance);
  const tenantTag = textField(row.tenantTag || row.tenant_tag || row.tenant) || (invoices[0] && invoices[0].tenantTag);
  return {
    id: customerId,
    name: customerName,
    invoiceCount: invoices.length || num(row.invoiceCount || row.invoice_count),
    balance: balance,
    invoices: invoices,
    tenantTag: tenantTag || undefined,
    tenantId: textField(row.tenantId || row.tenant_id) || (invoices[0] && invoices[0].tenantId) || undefined,
    tenantLabel: textField(row.tenantLabel || row.tenant_label) || (invoices[0] && invoices[0].tenantLabel) || undefined,
  };
}

function letterCustomerIdentityKey(invoice: { customerId?: string; customerName?: string; tenantTag?: string }): string {
  const cust = textField(invoice.customerId || invoice.customerName) || "Unknown";
  const tag = textField(invoice.tenantTag);
  return tag ? tag + "|" + cust : cust;
}

export function groupInvoicesByCustomer(invoices: LetterInvoice[]): LetterCustomer[] {
  const byId: Record<string, LetterCustomer> = {};
  const order: string[] = [];
  for (let i = 0; i < invoices.length; i++) {
    const invoice = invoices[i];
    const key = letterCustomerIdentityKey(invoice);
    let customer = byId[key];
    if (!customer) {
      customer = {
        id: invoice.customerId || invoice.customerName || "Unknown",
        name: invoice.customerName || invoice.customerId || key,
        invoiceCount: 0,
        balance: 0,
        invoices: [],
        tenantTag: invoice.tenantTag,
        tenantId: invoice.tenantId,
        tenantLabel: invoice.tenantLabel,
      };
      byId[key] = customer;
      order.push(key);
    }
    customer.invoices.push(invoice);
    customer.invoiceCount += 1;
    customer.balance += invoice.balance;
  }
  const out: LetterCustomer[] = [];
  for (let j = 0; j < order.length; j++) out.push(byId[order[j]]);
  out.sort(function (a, b) {
    if (b.balance !== a.balance) return b.balance - a.balance;
    return a.name.localeCompare(b.name);
  });
  return out;
}

export function parseLetterInvoicesPayload(
  payload: unknown,
  fallbackBucket: CollectionsBucket | null
): LetterInvoicesPayload {
  const wrapped = asRecord(payload);
  const bucket = parseCollectionsBucket(wrapped && (wrapped.bucket || wrapped.age)) || fallbackBucket;

  let customers: LetterCustomer[] = [];
  if (wrapped && Array.isArray(wrapped.customers)) {
    for (let i = 0; i < wrapped.customers.length; i++) {
      const customer = customerFromRow(wrapped.customers[i]);
      if (customer) customers.push(customer);
    }
  } else if (Array.isArray(payload)) {
    const looksNested = payload.some(function (row) {
      const rec = asRecord(row);
      return !!(rec && (Array.isArray(rec.invoices) || Array.isArray(rec.rows)));
    });
    if (looksNested) {
      for (let i = 0; i < payload.length; i++) {
        const customer = customerFromRow(payload[i]);
        if (customer) customers.push(customer);
      }
    } else {
      const invoices: LetterInvoice[] = [];
      for (let i = 0; i < payload.length; i++) {
        const invoice = invoiceFromRow(payload[i]);
        if (invoice) invoices.push(invoice);
      }
      customers = groupInvoicesByCustomer(invoices);
    }
  } else if (wrapped && (Array.isArray(wrapped.invoices) || Array.isArray(wrapped.rows))) {
    const rows = (wrapped.invoices || wrapped.rows) as unknown[];
    const invoices: LetterInvoice[] = [];
    for (let i = 0; i < rows.length; i++) {
      const invoice = invoiceFromRow(rows[i]);
      if (invoice) invoices.push(invoice);
    }
    customers = groupInvoicesByCustomer(invoices);
  }

  let invoiceCount = 0;
  let balance = 0;
  for (let i = 0; i < customers.length; i++) {
    invoiceCount += customers[i].invoices.length;
    balance += customers[i].balance;
  }

  return {
    bucket: bucket,
    source: textField(wrapped && wrapped.source) || "unknown",
    customers: customers,
    invoiceCount: invoiceCount,
    balance: balance,
    truncated: wrapped ? wrapped.truncated === true : false,
    lite: wrapped ? wrapped.lite === true : false,
  };
}

const AGING_INVOICE_PATHS = [
  "/api/collections/aging/invoices",
  "/api/collections/invoices",
  "/api/collections/letters/invoices",
];

function bucketQuery(bucket: CollectionsBucket | null, lite: boolean): string {
  const params = new URLSearchParams();
  if (bucket) params.set("bucket", bucket);
  if (lite) params.set("lite", "1");
  else params.set("full", "1");
  const qs = params.toString();
  return qs ? "?" + qs : "";
}

export async function fetchLetterCustomers(
  bucket: CollectionsBucket | null,
  fetcher: typeof fetch = fetch,
  opts?: { lite?: boolean }
): Promise<LetterInvoicesPayload & { error: string | null; status: number }> {
  const lite = !!(opts && opts.lite === true);
  let lastError = "Aging invoices API unavailable";
  let lastStatus = 0;
  for (let i = 0; i < AGING_INVOICE_PATHS.length; i++) {
    const path = AGING_INVOICE_PATHS[i] + bucketQuery(bucket, lite);
    try {
      const res = await fetcher(path, { cache: "no-store" });
      lastStatus = res.status;
      if (res.status === 401) {
        return {
          bucket: bucket,
          source: "none",
          customers: [],
          invoiceCount: 0,
          balance: 0,
          error: "Unauthorized",
          status: 401,
        };
      }
      if (res.status === 404) {
        lastError = path + " not found";
        continue;
      }
      const payload = await res.json().catch(function () {
        return null;
      });
      if (!res.ok) {
        const row = asRecord(payload);
        lastError = textField(row && row.error) || "Failed to load invoices (" + res.status + ")";
        continue;
      }
      const parsed = parseLetterInvoicesPayload(payload, bucket);
      parsed.source = parsed.source === "unknown" ? AGING_INVOICE_PATHS[i] : parsed.source;
      return Object.assign({}, parsed, { error: null, status: res.status });
    } catch (e: any) {
      lastError = e && e.message ? String(e.message) : "Invoices request failed";
    }
  }
  return {
    bucket: bucket,
    source: "none",
    customers: [],
    invoiceCount: 0,
    balance: 0,
    error: lastError,
    status: lastStatus,
  };
}
