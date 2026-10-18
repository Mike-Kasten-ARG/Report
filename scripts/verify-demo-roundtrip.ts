/**
 * Read-only Demo filter round-trip check against DATABASE_URL.
 *
 * For every vendor and customer (not a sample), compute the Demo alias,
 * invert it, and compare warehouse totals for the decoded value vs the
 * real value. Prints pass/fail counts per endpoint.
 *
 *   DATABASE_URL=... COMPANY_TAG=yb npx tsx scripts/verify-demo-roundtrip.ts
 *
 * SELECT only — never ALTER NTE_*.
 */
import { neon } from "@neondatabase/serverless";
import { overlayVendorAlias, resolveInformVendor, DEMO_UNKNOWN_VENDOR } from "../app/lib/demo/vendorAlias";
import {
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

  const [invoiceVendors, apOpenVendors, apPaidVendors] = await Promise.all([
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(d."MAIN.VNAME"), ''), NULLIF(TRIM(d."PRIMARY.VENDOR"), ''), 'Unknown') as label
      FROM public.nte_invoice_d d
      WHERE TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND (${tag}::text IS NULL OR TRIM(d.tenant_id::text) = ${tag})
      ORDER BY 1
    `,
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(ap.name), ''), NULLIF(TRIM(ap.vendor_num), ''), 'Unknown') as label
      FROM public.nte_accounting_open_ap ap
      WHERE (${tag}::text IS NULL OR TRIM(ap.tenant_id::text) = ${tag})
      ORDER BY 1
    `,
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(pay.vname), ''), NULLIF(TRIM(pay.name2), ''), NULLIF(TRIM(pay.vendor_num), ''), 'Unknown') as label
      FROM public.nte_accounting_payments_ap pay
      WHERE (${tag}::text IS NULL OR TRIM(pay.tenant_id::text) = ${tag})
      ORDER BY 1
    `,
  ]);
  const vendors: string[] = [];
  const vendorSeen: Record<string, true> = {};
  const vendorSets = [invoiceVendors, apOpenVendors, apPaidVendors];
  for (let s = 0; s < vendorSets.length; s++) {
    const rows = vendorSets[s] as Row[];
    for (let i = 0; i < rows.length; i++) {
      const label = String(rows[i].label || "").trim();
      const k = label.toLowerCase();
      if (!label || vendorSeen[k]) continue;
      vendorSeen[k] = true;
      vendors.push(label);
    }
  }

  const [invoiceCust, soCust, arOpenCust, arPaidCust, quoteCust] = await Promise.all([
    sql`
      SELECT DISTINCT TRIM(h.cust_num) as cust_num,
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as name
      FROM public.nte_invoice_h h
      WHERE (${tag}::text IS NULL OR TRIM(h.tenant_id::text) = ${tag})
      ORDER BY 1
    `,
    sql`
      SELECT DISTINCT TRIM(h.cust_num) as cust_num,
        COALESCE(NULLIF(TRIM(h.cname), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as name
      FROM public.nte_so_h h
      WHERE (${tag}::text IS NULL OR TRIM(h.tenant_id::text) = ${tag})
      ORDER BY 1
    `,
    sql`
      SELECT DISTINCT TRIM(ar.cust_num) as cust_num,
        COALESCE(NULLIF(TRIM(ar.shipto), ''), NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as name
      FROM public.nte_accounting_open_ar ar
      WHERE (${tag}::text IS NULL OR TRIM(ar.tenant_id::text) = ${tag})
      ORDER BY 1
    `,
    sql`
      SELECT DISTINCT TRIM(pay.cust_num) as cust_num,
        COALESCE(NULLIF(TRIM(pay.name), ''), NULLIF(TRIM(pay.shipto), ''), NULLIF(TRIM(pay.cust_num), ''), 'Unknown') as name
      FROM public.nte_accounting_payments_ar pay
      WHERE (${tag}::text IS NULL OR TRIM(pay.tenant_id::text) = ${tag})
      ORDER BY 1
    `,
    sql`
      SELECT DISTINCT TRIM(h.cust_num) as cust_num,
        COALESCE(NULLIF(TRIM(h.cust_name), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as name
      FROM public.nte_quotes_h h
      WHERE (${tag}::text IS NULL OR TRIM(h.tenant_id::text) = ${tag})
      ORDER BY 1
    `,
  ]);
  const customers: Array<{ custNum: string; name: string }> = [];
  const custSeen: Record<string, true> = {};
  const custSets = [invoiceCust, soCust, arOpenCust, arPaidCust, quoteCust];
  for (let s = 0; s < custSets.length; s++) {
    const rows = custSets[s] as Row[];
    for (let i = 0; i < rows.length; i++) {
      const custNum = String(rows[i].cust_num || "").trim();
      const name = String(rows[i].name || "").trim();
      const k = custNum.toLowerCase() + "\0" + name.toLowerCase();
      if ((!custNum && !name) || custSeen[k]) continue;
      custSeen[k] = true;
      customers.push({ custNum: custNum, name: name });
    }
  }

  async function vendorSales(name: string) {
    const rows = (await sql`
      SELECT COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."EXT.SALES"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as sales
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

  async function customerQuotes(name: string) {
    const rows = (await sql`
      SELECT COUNT(*)::numeric as n, COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_tot), ',', ''), ' ', ''), '')::numeric, 0)), 0) as sales
      FROM public.nte_quotes_h h
      WHERE LOWER(COALESCE(NULLIF(TRIM(h.cust_name), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${name})
        AND (${tag}::text IS NULL OR TRIM(h.tenant_id::text) = ${tag})
    `) as Row[];
    return { n: num(rows[0] && rows[0].n), sales: num(rows[0] && rows[0].sales) };
  }

  async function customerArOpen(name: string) {
    const rows = (await sql`
      SELECT COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(ar.balance), ',', ''), ' ', ''), '')::numeric, 0)), 0) as balance
      FROM public.nte_accounting_open_ar ar
      WHERE LOWER(COALESCE(NULLIF(TRIM(ar.shipto), ''), NULLIF(TRIM(ar.cust_num), ''), 'Unknown')) = LOWER(${name})
        AND (${tag}::text IS NULL OR TRIM(ar.tenant_id::text) = ${tag})
    `) as Row[];
    return num(rows[0] && rows[0].balance);
  }

  async function customerArPaid(name: string) {
    const rows = (await sql`
      SELECT COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(pay.amount), ',', ''), ' ', ''), '')::numeric, 0)), 0) as paid
      FROM public.nte_accounting_payments_ar pay
      WHERE LOWER(COALESCE(NULLIF(TRIM(pay.name), ''), NULLIF(TRIM(pay.shipto), ''), NULLIF(TRIM(pay.cust_num), ''), 'Unknown')) = LOWER(${name})
        AND (${tag}::text IS NULL OR TRIM(pay.tenant_id::text) = ${tag})
    `) as Row[];
    return num(rows[0] && rows[0].paid);
  }

  async function customerReturns(name: string) {
    const rows = (await sql`
      SELECT COUNT(*)::numeric as n
      FROM public.nte_invoice_h h
      WHERE LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${name})
        AND COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.tot_sls), ',', ''), ' ', ''), '')::numeric, 0) < 0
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

  for (let i = 0; i < vendors.length; i++) {
    const real = vendors[i];
    const alias = overlayVendorAlias(real);
    const decoded = resolveInformVendor(alias, vendors);
    check("vendor-invert", decoded === real, real + " -> " + alias + " -> " + decoded);
    check("vendor-real-name-unknown", resolveInformVendor(real, vendors) === DEMO_UNKNOWN_VENDOR);
    if (decoded === DEMO_UNKNOWN_VENDOR) {
      check("top-products", false, "unknown decode for " + real);
      check("line-drill", false, "unknown decode for " + real);
      check("ap-open", false, "unknown decode for " + real);
      check("ap-paid", false, "unknown decode for " + real);
      continue;
    }
    const salesReal = await vendorSales(real);
    const salesDecoded = await vendorSales(decoded);
    check("top-products", salesReal === salesDecoded, real + " sales " + salesReal + " vs " + salesDecoded);
    check("line-drill", salesReal === salesDecoded, real + " lines " + salesReal + " vs " + salesDecoded);
    const apOpenReal = await vendorApOpen(real);
    const apOpenDecoded = await vendorApOpen(decoded);
    check("ap-open", apOpenReal === apOpenDecoded, real + " ap-open " + apOpenReal + " vs " + apOpenDecoded);
    const apPaidReal = await vendorApPaid(real);
    const apPaidDecoded = await vendorApPaid(decoded);
    check("ap-paid", apPaidReal === apPaidDecoded, real + " ap-paid " + apPaidReal + " vs " + apPaidDecoded);
  }

  for (let i = 0; i < customers.length; i++) {
    const pair = customers[i];
    const alias = overlayCustomerFilterAlias(pair.custNum || pair.name);
    const decoded = resolveCustomerFilterPair(alias, customers);
    const ok = decoded.name === pair.name || (pair.custNum && decoded.custNum === pair.custNum);
    check("customer-invert", !!ok, pair.name + " -> " + alias + " -> " + decoded.name);
    check(
      "customer-real-name-unknown",
      !pair.name || resolveCustomerFilterPair(pair.name, customers).name === DEMO_UNKNOWN_CUSTOMER
    );
    if (!ok || decoded.name === DEMO_UNKNOWN_CUSTOMER) {
      check("quotes", false, "unknown decode for " + pair.name);
      check("ar-open", false, "unknown decode for " + pair.name);
      check("ar-paid", false, "unknown decode for " + pair.name);
      check("returns", false, "unknown decode for " + pair.name);
      continue;
    }
    const qReal = await customerQuotes(pair.name);
    const qDecoded = await customerQuotes(decoded.name);
    check("quotes", qReal.n === qDecoded.n && qReal.sales === qDecoded.sales, pair.name + " quotes");
    const arOpenReal = await customerArOpen(pair.name);
    const arOpenDecoded = await customerArOpen(decoded.name);
    check("ar-open", arOpenReal === arOpenDecoded, pair.name + " ar-open");
    const arPaidReal = await customerArPaid(pair.name);
    const arPaidDecoded = await customerArPaid(decoded.name);
    check("ar-paid", arPaidReal === arPaidDecoded, pair.name + " ar-paid");
    const retReal = await customerReturns(pair.name);
    const retDecoded = await customerReturns(decoded.name);
    check("returns", retReal === retDecoded, pair.name + " returns");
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
