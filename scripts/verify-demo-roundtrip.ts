/**
 * Read-only Demo filter round-trip check against DATABASE_URL.
 *
 * Loads candidates through the same loaders the routes use, emits aliases
 * from the per-tenant bound collision-resolved map, decodes with the same
 * map, and compares warehouse totals. Customers are compared by cust_num.
 *
 *   DATABASE_URL=... COMPANY_TAG=yb npm run demo-roundtrip
 *
 * SELECT only — never ALTER NTE_*.
 */
import { neon } from "@neondatabase/serverless";
import {
  loadCustomerCandidates,
  loadVendorCandidates,
  NTE_ACCOUNTING_PAYMENTS_AR_COLUMNS,
} from "../app/lib/demo/resolveIdentityFilter";
import {
  overlayVendorAliasForCandidates,
  resolveInformVendor,
  DEMO_UNKNOWN_VENDOR,
  standaloneVendorAlias,
} from "../app/lib/demo/vendorAlias";
import {
  customerAliasMapsForCandidates,
  overlayCustomerFilterAlias,
  resolveCustomerFilterPair,
  DEMO_UNKNOWN_CUSTOMER,
} from "../app/lib/demo/customerFilterAlias";

type Row = Record<string, unknown>;

function num(value: unknown) {
  return Number(value) || 0;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is required (read-only).");
    process.exit(2);
  }
  const sql = neon(url);
  const tag = process.env.COMPANY_TAG || null;

  const payCols = (await sql`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'nte_accounting_payments_ar'
    ORDER BY ordinal_position
  `) as Row[];
  const livePay = payCols.map(function (row) {
    return String(row.column_name || "");
  });
  const missing = NTE_ACCOUNTING_PAYMENTS_AR_COLUMNS.filter(function (col) {
    return livePay.indexOf(col) < 0;
  });
  const forbidden = ["name", "shipto", "amount"].filter(function (col) {
    return livePay.indexOf(col) >= 0;
  });
  if (missing.length) {
    console.error("payments_ar missing expected columns: " + missing.join(", "));
    process.exit(2);
  }
  if (forbidden.length) {
    console.error("payments_ar unexpectedly has: " + forbidden.join(", ") + " — update the loader");
  }
  if (livePay.indexOf("name") >= 0 || livePay.indexOf("shipto") >= 0) {
    console.error("payments_ar has name/shipto in this database; loader must not assume they exist in prod.");
  }

  const vendors = await loadVendorCandidates(tag);
  const customers = await loadCustomerCandidates(tag);
  const customerMaps = customerAliasMapsForCandidates(customers, tag);

  async function topProductsSales(name: string) {
    const rows = (await sql`
      SELECT COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as sales
      FROM public.nte_invoice_d d
      WHERE TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND LOWER(COALESCE(NULLIF(TRIM(d."MAIN.VNAME"), ''), NULLIF(TRIM(d."PRIMARY.VENDOR"), ''), 'Unknown')) = LOWER(${name})
        AND (${tag}::text IS NULL OR TRIM(d.tenant_id::text) = ${tag})
    `) as Row[];
    return num(rows[0] && rows[0].sales);
  }

  async function vendorApOpen(name: string) {
    const rows = (await sql`
      SELECT COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(ap.balance), ',', ''), ' ', ''), '')::numeric, 0)), 0) as balance
      FROM public.nte_accounting_open_ap ap
      WHERE LOWER(COALESCE(NULLIF(TRIM(ap.name), ''), NULLIF(TRIM(ap.vendor_num), ''), 'Unknown')) = LOWER(${name})
        AND (${tag}::text IS NULL OR TRIM(ap.tenant_id::text) = ${tag})
    `) as Row[];
    return num(rows[0] && rows[0].balance);
  }

  async function vendorApPaid(name: string) {
    const rows = (await sql`
      SELECT COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(pay.payment_amount), ',', ''), ' ', ''), '')::numeric, 0)), 0) as paid
      FROM public.nte_accounting_payments_ap pay
      WHERE LOWER(COALESCE(NULLIF(TRIM(pay.vname), ''), NULLIF(TRIM(pay.name2), ''), NULLIF(TRIM(pay.vendor_num), ''), 'Unknown')) = LOWER(${name})
        AND (${tag}::text IS NULL OR TRIM(pay.tenant_id::text) = ${tag})
    `) as Row[];
    return num(rows[0] && rows[0].paid);
  }

  async function customerQuotes(custNum: string) {
    const rows = (await sql`
      SELECT COUNT(*)::numeric as n, COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_tot), ',', ''), ' ', ''), '')::numeric, 0)), 0) as sales
      FROM public.nte_quotes_h h
      WHERE LOWER(NULLIF(TRIM(h.cust_num), '')) = LOWER(${custNum})
        AND (${tag}::text IS NULL OR TRIM(h.tenant_id::text) = ${tag})
    `) as Row[];
    return { n: num(rows[0] && rows[0].n), sales: num(rows[0] && rows[0].sales) };
  }

  async function customerArOpen(custNum: string) {
    const rows = (await sql`
      SELECT COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(ar.balance), ',', ''), ' ', ''), '')::numeric, 0)), 0) as balance
      FROM public.nte_accounting_open_ar ar
      WHERE LOWER(NULLIF(TRIM(ar.cust_num), '')) = LOWER(${custNum})
        AND (${tag}::text IS NULL OR TRIM(ar.tenant_id::text) = ${tag})
    `) as Row[];
    return num(rows[0] && rows[0].balance);
  }

  async function customerArPaid(custNum: string) {
    const rows = (await sql`
      SELECT COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(pay.payment_amount), ',', ''), ' ', ''), '')::numeric, 0)), 0) as paid
      FROM public.nte_accounting_payments_ar pay
      WHERE LOWER(NULLIF(TRIM(pay.cust_num), '')) = LOWER(${custNum})
        AND (${tag}::text IS NULL OR TRIM(pay.tenant_id::text) = ${tag})
    `) as Row[];
    return num(rows[0] && rows[0].paid);
  }

  async function customerReturns(custNum: string) {
    const rows = (await sql`
      SELECT COUNT(*)::numeric as n
      FROM public.nte_invoice_h h
      WHERE LOWER(NULLIF(TRIM(h.cust_num), '')) = LOWER(${custNum})
        AND COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) < 0
        AND (${tag}::text IS NULL OR TRIM(h.tenant_id::text) = ${tag})
    `) as Row[];
    return num(rows[0] && rows[0].n);
  }

  type Bucket = { name: string; pass: number; fail: number };
  const buckets: Record<string, Bucket> = {};
  function bucket(name: string): Bucket {
    if (!buckets[name]) buckets[name] = { name: name, pass: 0, fail: 0 };
    return buckets[name];
  }
  function check(name: string, ok: boolean, detail?: string) {
    const b = bucket(name);
    if (ok) b.pass += 1;
    else {
      b.fail += 1;
      if (detail) console.error("FAIL " + name + ": " + detail);
    }
  }

  console.log("Vendors: " + vendors.length + "  Customers: " + customers.length + (tag ? "  tag=" + tag : ""));

  const vendorSeen: Record<string, true> = {};
  for (let i = 0; i < vendors.length; i++) {
    const real = vendors[i];
    const key = real.toLowerCase();
    if (vendorSeen[key]) continue;
    vendorSeen[key] = true;
    const alias = overlayVendorAliasForCandidates(real, vendors, tag);
    const decoded = resolveInformVendor(alias, vendors);
    check("vendor-invert", decoded === real, real + " -> " + alias + " -> " + decoded);
    check("vendor-real-name-unknown", resolveInformVendor(real, vendors) === DEMO_UNKNOWN_VENDOR);
    const standalone = standaloneVendorAlias(real);
    if (standalone !== alias) {
      check("vendor-emit-bound", resolveInformVendor(standalone, vendors) !== decoded || decoded === real);
    }
    if (decoded === DEMO_UNKNOWN_VENDOR) {
      check("top-products", false, "unknown decode for " + real);
      check("line-drill", false, "unknown decode for " + real);
      check("ap-open", false, "unknown decode for " + real);
      check("ap-paid", false, "unknown decode for " + real);
      continue;
    }
    const salesReal = await topProductsSales(real);
    const salesDecoded = await topProductsSales(decoded);
    check("top-products", salesReal === salesDecoded, real + " sales " + salesReal + " vs " + salesDecoded);
    check("line-drill", salesReal === salesDecoded, real + " lines " + salesReal + " vs " + salesDecoded);
    const apOpenReal = await vendorApOpen(real);
    const apOpenDecoded = await vendorApOpen(decoded);
    check("ap-open", apOpenReal === apOpenDecoded, real + " ap-open " + apOpenReal + " vs " + apOpenDecoded);
    const apPaidReal = await vendorApPaid(real);
    const apPaidDecoded = await vendorApPaid(decoded);
    check("ap-paid", apPaidReal === apPaidDecoded, real + " ap-paid " + apPaidReal + " vs " + apPaidDecoded);
  }

  const custSeen: Record<string, true> = {};
  for (let i = 0; i < customers.length; i++) {
    const pair = customers[i];
    if (!pair.custNum) continue;
    const ident = pair.custNum.toLowerCase();
    if (custSeen[ident]) continue;
    custSeen[ident] = true;
    const alias =
      customerMaps.toAlias[pair.custNum] ||
      customerMaps.toAlias[pair.name] ||
      overlayCustomerFilterAlias(pair.custNum);
    const decoded = resolveCustomerFilterPair(alias, customers);
    const ok = !!(decoded.custNum && decoded.custNum.toLowerCase() === pair.custNum.toLowerCase());
    check("customer-invert", ok, pair.custNum + " " + pair.name + " -> " + alias + " -> " + decoded.custNum);
    if (pair.name && !/^\d+$/.test(pair.name)) {
      check(
        "customer-real-name-unknown",
        resolveCustomerFilterPair(pair.name, customers).name === DEMO_UNKNOWN_CUSTOMER
      );
    }
    if (!ok || !decoded.custNum) {
      check("quotes", false, "unknown decode for " + pair.custNum);
      check("ar-open", false, "unknown decode for " + pair.custNum);
      check("ar-paid", false, "unknown decode for " + pair.custNum);
      check("returns", false, "unknown decode for " + pair.custNum);
      continue;
    }
    const qReal = await customerQuotes(pair.custNum);
    const qDecoded = await customerQuotes(decoded.custNum);
    check("quotes", qReal.n === qDecoded.n && qReal.sales === qDecoded.sales, pair.custNum + " quotes");
    const arOpenReal = await customerArOpen(pair.custNum);
    const arOpenDecoded = await customerArOpen(decoded.custNum);
    check("ar-open", arOpenReal === arOpenDecoded, pair.custNum + " ar-open");
    const arPaidReal = await customerArPaid(pair.custNum);
    const arPaidDecoded = await customerArPaid(decoded.custNum);
    check("ar-paid", arPaidReal === arPaidDecoded, pair.custNum + " ar-paid");
    const retReal = await customerReturns(pair.custNum);
    const retDecoded = await customerReturns(decoded.custNum);
    check("returns", retReal === retDecoded, pair.custNum + " returns");
  }

  const names = Object.keys(buckets);
  let failed = 0;
  for (let i = 0; i < names.length; i++) {
    const b = buckets[names[i]];
    failed += b.fail;
    console.log((b.fail ? "FAIL" : "PASS") + "  " + b.name + "  pass=" + b.pass + " fail=" + b.fail);
  }
  process.exit(failed ? 1 : 0);
}

main().catch(function (err) {
  console.error(err);
  process.exit(1);
});
