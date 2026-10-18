import { getSql } from "../db";
import { dashHref } from "../dashHref";
import { loadOpenArPosition, sidebarArFilters, type OpenArPosition } from "../openArOverdue";
import { makePrediction } from "./format";
import { collectionsAcceleration, limitPredictions, moneyLabel, pctLabel } from "./rules";
import type { Prediction, PredictContext } from "./types";
import type { TenantScope } from "../tenant-scope";
import { tenantTagsFrom } from "../tenantScopeQuery";
import { isCombinedScope, masterKey, tenantTagOf, withTenantField } from "../tenantScopeQuery";

function href(ctx: PredictContext, path: string, extra?: Record<string, string>) {
  return dashHref(
    path,
    { year: ctx.year, month: ctx.month, salesman: ctx.salesman, branch: ctx.branch, productLine: ctx.productLine, priceGroup: ctx.priceGroup },
    extra
  );
}

export function companyCollectionsFromPosition(position: OpenArPosition, href: string): Prediction | null {
  if (!position || !position.ready) return null;
  if (!(position.arOverdue > 0 && position.arOverduePct >= 0.15)) return null;
  return makePrediction({
    type: "collections",
    typeLabel: "Collections risk",
    subjectKey: "open-ar",
    title: "Forecast collections risk · open AR",
    forecast:
      "Open AR " +
      moneyLabel(position.ar) +
      " has " +
      moneyLabel(position.arOverdue) +
      " past due (" +
      pctLabel(position.arOverduePct, 0) +
      ") — collections pressure is already on the books.",
    confidencePct: Math.min(92, 50 + position.arOverduePct * 50),
    drivers: [
      "Shared overdue source with AR Open · " +
        moneyLabel(position.arOverdue) +
        " overdue (" +
        pctLabel(position.arOverduePct, 0) +
        ")",
    ],
    action: "Work AR Open overdue invoices.",
    href: href,
    subject: { kind: "ledger", key: "open-ar", name: "Open AR" },
    metrics: { openAr: position.ar, overdue: position.arOverdue },
  });
}

export function customerCollectionsFromRows(
  rows: Array<Record<string, unknown>>,
  hrefFor: (cust: string, tenant?: string) => string,
  ctx?: PredictContext | null
): Prediction[] {
  const combined = !!(ctx && isCombinedScope(ctx));
  const out: Prediction[] = [];
  const list = Array.isArray(rows) ? rows : [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i] || {};
    const input = {
      openAr: Number(row.open_ar) || 0,
      overdue: Number(row.overdue) || 0,
      currentAge: Number(row.current_age) || 0,
      aged61: Number(row.aged_61) || 0,
      aged91: Number(row.aged_91) || 0,
    };
    const score = collectionsAcceleration(input);
    if (score < 50) continue;
    const name = String(row.name || row.cust || "Customer").trim();
    const cust = String(row.cust || "").trim();
    const tenant = tenantTagOf(row);
    const overduePct = input.openAr > 0 ? input.overdue / input.openAr : 0;
    out.push(
      makePrediction({
        type: "collections",
        typeLabel: "Collections risk",
        subjectKey: combined ? masterKey(tenant, cust || name) : cust || name,
        title: "Forecast collections risk · " + name,
        forecast:
          name +
          " looks like aging is accelerating — new invoices are still landing while older balances sit past due.",
        confidencePct: score,
        drivers: [
          "Open AR " + moneyLabel(input.openAr) + " · overdue " + moneyLabel(input.overdue) + " (" + pctLabel(overduePct, 0) + ")",
          "0–30 invoice-age " + moneyLabel(input.currentAge) + " still open",
          "61+ " + moneyLabel(input.aged61) + " · 91+ " + moneyLabel(input.aged91),
        ],
        action: "Work AR Open overdue for this account before the next invoice ages.",
        href: hrefFor(cust, combined ? tenant : undefined),
        subject: withTenantField({ kind: "customer", key: cust, name: name }, tenant, combined),
        tenant: combined ? tenant : undefined,
        metrics: {
          openAr: input.openAr,
          overdue: input.overdue,
          currentAge: input.currentAge,
          aged61: input.aged61,
          aged91: input.aged91,
        },
      })
    );
  }
  return out;
}

export async function predictCollections(
  ctx: PredictContext,
  preloaded?: { position?: OpenArPosition | null }
): Promise<Prediction[]> {
  const tags = tenantTagsFrom(ctx);
  const salesman = ctx.salesman && ctx.salesman !== "all" ? ctx.salesman : null;
  const branch = ctx.branch && ctx.branch !== "all" ? ctx.branch : null;
  const openHref = href(ctx, "/ar-ap-dash/open", { overdue: "1" });
  let position = preloaded && preloaded.position ? preloaded.position : null;
  if (!position || !position.ready) {
    position = await loadOpenArPosition(
      sidebarArFilters({ companyTag: ctx.companyTag || tags[0], salesman: salesman, branch: branch })
    );
  }
  if (!position.ready) {
    throw new Error(position.error || "Collections overdue data unavailable");
  }
  const out: Prediction[] = [];
  const company = companyCollectionsFromPosition(position, openHref);
  if (company) out.push(company);
  try {
    const sql = getSql();
    const rows = await sql`
    SELECT
      x.tenant_tag,
      x.cust,
      x.name,
      x.open_ar,
      x.overdue,
      x.current_age,
      x.aged_61,
      x.aged_91
    FROM (
      SELECT
        ar.tenant_tag,
        COALESCE(NULLIF(TRIM(ar.cust_num), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
        MAX(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(ar.shipto), ''), NULLIF(TRIM(ar.cust_num), ''), 'Unknown')) as name,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as open_ar,
        COALESCE(SUM(CASE
          WHEN due_date IS NOT NULL AND due_date < CURRENT_DATE
          THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0)
          ELSE 0
        END), 0) as overdue,
        COALESCE(SUM(CASE
          WHEN inv_date IS NOT NULL AND GREATEST(0, CURRENT_DATE - inv_date) <= 30
          THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0)
          ELSE 0
        END), 0) as current_age,
        COALESCE(SUM(CASE
          WHEN inv_date IS NOT NULL AND GREATEST(0, CURRENT_DATE - inv_date) > 60
          THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0)
          ELSE 0
        END), 0) as aged_61,
        COALESCE(SUM(CASE
          WHEN inv_date IS NOT NULL AND GREATEST(0, CURRENT_DATE - inv_date) > 90
          THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0)
          ELSE 0
        END), 0) as aged_91
      FROM (
        SELECT
          TRIM(ar.tenant_id::text) as tenant_tag,
          ar.cust_num,
          ar.shipto,
          ar.slsmn,
          ar.branch,
          ar.balance,
          ar.invoice_num,
          CASE
            WHEN NULLIF(TRIM(ar.invoice_date), '') IS NULL THEN NULL
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ar.invoice_date)::timestamp::date
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as inv_date,
          CASE
            WHEN NULLIF(TRIM(ar.due_date), '') IS NULL THEN NULL
            WHEN TRIM(ar.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ar.due_date)::timestamp::date
            WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(ar.due_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as due_date
        FROM public.nte_accounting_open_ar ar
        WHERE 1=1
          AND TRIM(ar.tenant_id::text) = ANY(${tags}::text[])
      ) ar
      LEFT JOIN public.nte_invoice_h h
        ON NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(ar.invoice_num), '')
        AND TRIM(h.tenant_id::text) = ar.tenant_tag
        AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
      WHERE 1=1
        AND (${salesman}::text IS NULL OR (LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x) OR LOWER(NULLIF(TRIM(ar.slsmn), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x)))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(ar.branch), ''), NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
      GROUP BY 1, 2
    ) x
    WHERE x.open_ar > 0
    ORDER BY x.aged_61 DESC, x.overdue DESC
    LIMIT 40
  `;
    out.push.apply(
      out,
      customerCollectionsFromRows(rows as Array<Record<string, unknown>>, function (cust: string, tenant?: string) {
        const extra: Record<string, string> = { customer: cust, overdue: "1" };
        if (tenant) extra.tenant = tenant;
        return href(ctx, "/ar-ap-dash/open", extra);
      }, ctx)
    );
  } catch (_e) {
    // Company warning from the shared overdue source still stands.
  }
  return limitPredictions(out);
}
