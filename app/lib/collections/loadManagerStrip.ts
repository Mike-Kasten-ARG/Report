import type { NextResponse } from "next/server";
import { getSql } from "../db";
import { requireCollectionsTenantScope } from "./letterAuth";
import { loadCollectionsAgingSummary } from "./loadAging";
import { resolveNteTags } from "../tenantScopeQuery";
import type { TenantScope } from "../tenant-scope";
import { loadOverPromiseWorklist } from "./loadOverPromise";
import { exceedingPromiseMetric } from "./overPromise";
import {
  agingBucketsFromApiPayload,
  agingFromSqlRows,
  countMetric,
  dbUnavailable,
  emptyCountMetric,
  emptyManagerStrip,
  emptyStripAging,
  lettersSentFromHistory,
  markAgingSource,
  type CollectionsManagerStripPayload,
  type StripAging,
  type StripCountMetric,
} from "./managerStrip";

function asRecord(row: unknown): Record<string, unknown> {
  if (row && typeof row === "object") return row as Record<string, unknown>;
  return {};
}

function combineCountMetrics(parts: StripCountMetric[]): StripCountMetric {
  let count = 0;
  let amount = 0;
  let available = false;
  let note: string | null = null;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part || part.available === false) {
      if (!note && part && part.note) note = part.note;
      continue;
    }
    available = true;
    count += Number(part.count) || 0;
    amount += Number(part.amount) || 0;
  }
  if (!available) return emptyCountMetric(note);
  return countMetric({ count: count, amount: amount });
}

/** Same loader as GET /api/collections/aging (Coder 1 / Big Dog). */
export async function loadAgingFromCollectionsApi(
  companyTag: string,
  scope?: TenantScope
): Promise<StripAging | null> {
  try {
    const summary = await loadCollectionsAgingSummary({ companyTag: companyTag, scope: scope });
    const parsed = agingBucketsFromApiPayload(summary);
    if (parsed) return markAgingSource(parsed, "aging-api");
    return null;
  } catch {
    return null;
  }
}

/** Same Coder 1 buckets, invoice grain, when the aging routes are not live yet. */
export async function loadAgingFromOpenAr(companyTag: string, scope?: TenantScope): Promise<StripAging> {
  const tenantTags = resolveNteTags({ companyTag: companyTag, scope: scope });
  try {
    const sql = getSql();
    const rows = await sql`
      SELECT
        MAX(x.as_of) as as_of,
        x.bucket_id,
        COALESCE(SUM(x.balance), 0) as balance,
        COUNT(*)::int as invoice_count,
        COUNT(DISTINCT (x.tenant_tag, x.customer_key))::int as customer_count
      FROM (
        SELECT
          (now() AT TIME ZONE 'America/New_York')::date::text as as_of,
          TRIM(ar.tenant_id::text) as tenant_tag,
          COALESCE(NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as customer_key,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0) as balance,
          CASE
            WHEN due_date IS NULL THEN 'current'
            WHEN ((now() AT TIME ZONE 'America/New_York')::date - due_date) < 1 THEN 'current'
            WHEN ((now() AT TIME ZONE 'America/New_York')::date - due_date) < 30 THEN '1-30'
            WHEN ((now() AT TIME ZONE 'America/New_York')::date - due_date) < 60 THEN '30-60'
            WHEN ((now() AT TIME ZONE 'America/New_York')::date - due_date) < 90 THEN '60-90'
            WHEN ((now() AT TIME ZONE 'America/New_York')::date - due_date) < 120 THEN '90-120'
            ELSE '120+'
          END as bucket_id
        FROM (
          SELECT
            ar.tenant_id,
            ar.cust_num,
            ar.balance,
            CASE
              WHEN NULLIF(TRIM(ar.due_date), '') IS NULL THEN NULL
              WHEN TRIM(ar.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ar.due_date)::timestamp::date
              WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              ELSE NULL
            END as due_date
          FROM public.nte_accounting_open_ar ar
          WHERE 1=1
            AND TRIM(ar.tenant_id::text) = ANY(${tenantTags}::text[])
        ) ar
      ) x
      WHERE x.balance > 0
      GROUP BY x.bucket_id
    `;
    const mapped: Array<{ bucketId: unknown; balance: unknown; invoiceCount: unknown; customerCount: unknown }> = [];
    let asOf: string | null = null;
    for (let i = 0; i < rows.length; i++) {
      const rec = asRecord(rows[i]);
      if (!asOf && rec.as_of) asOf = String(rec.as_of).slice(0, 10);
      mapped.push({
        bucketId: rec.bucket_id,
        balance: rec.balance,
        invoiceCount: rec.invoice_count,
        customerCount: rec.customer_count,
      });
    }
    return agingFromSqlRows(mapped, asOf);
  } catch (e) {
    return emptyStripAging("Failed to load open AR aging.");
  }
}

export async function loadOpenPtp(tenantId: string): Promise<StripCountMetric> {
  const id = String(tenantId || "").trim();
  if (!id) return emptyCountMetric("Promise-to-pay is not available yet.");
  try {
    const sql = getSql();
    const rows = await sql`
      SELECT
        COALESCE(SUM(CASE
          WHEN LOWER(COALESCE(status, '')) = 'open' AND follow_up_at >= (now() AT TIME ZONE 'America/New_York')::date THEN amount
          ELSE 0
        END), 0) as amount,
        COALESCE(SUM(CASE
          WHEN LOWER(COALESCE(status, '')) = 'open' AND follow_up_at >= (now() AT TIME ZONE 'America/New_York')::date THEN 1
          ELSE 0
        END), 0)::int as count
      FROM public.collection_promises
      WHERE tenant_id = ${id}::uuid
    `;
    const rec = asRecord(rows[0]);
    return countMetric({ count: rec.count, amount: rec.amount });
  } catch (e) {
    if (dbUnavailable(e)) return emptyCountMetric("Promise-to-pay is not available yet.");
    return emptyCountMetric("Promise-to-pay is not available yet.");
  }
}

export async function loadLettersSent(tenantId: string): Promise<StripCountMetric> {
  const id = String(tenantId || "").trim();
  if (!id) return emptyCountMetric("Letter history is not available yet.");
  try {
    const sql = getSql();
    const rows = await sql`
      SELECT
        COUNT(*)::int as total,
        COALESCE(SUM(CASE WHEN LOWER(COALESCE(action, '')) IN ('pdf', 'print', 'printed') THEN 1 ELSE 0 END), 0)::int as pdf_count
      FROM public.collection_letter_assignments
      WHERE tenant_id = ${id}::uuid
    `;
    const rec = asRecord(rows[0]);
    return lettersSentFromHistory({ total: rec.total, pdfCount: rec.pdf_count, hasAction: true });
  } catch (e) {
    const msg = String((e && (e as { message?: string }).message) || e || "").toLowerCase();
    if (msg.indexOf("action") >= 0 && (msg.indexOf("does not exist") >= 0 || msg.indexOf("column") >= 0)) {
      try {
        const sql = getSql();
        const rows = await sql`
          SELECT COUNT(*)::int as total
          FROM public.collection_letter_assignments
          WHERE tenant_id = ${id}::uuid
        `;
        const rec = asRecord(rows[0]);
        return lettersSentFromHistory({ total: rec.total, hasAction: false });
      } catch (inner) {
        if (dbUnavailable(inner)) return emptyCountMetric("Letter history is not available yet.");
        return emptyCountMetric("Letter history is not available yet.");
      }
    }
    if (dbUnavailable(e)) return emptyCountMetric("Letter history is not available yet.");
    return emptyCountMetric("Letter history is not available yet.");
  }
}

export async function loadOverdueFollowUpsFromStore(tenantId: string): Promise<StripCountMetric> {
  const id = String(tenantId || "").trim();
  if (!id) return emptyCountMetric("Follow-up dates are not available yet.");
  try {
    const sql = getSql();
    const rows = await sql`
      SELECT COUNT(*)::int as count
      FROM public.collection_task_follow_ups
      WHERE tenant_id = ${id}::uuid
        AND follow_up_at < (now() AT TIME ZONE 'America/New_York')::date
    `;
    const rec = asRecord(rows[0]);
    return countMetric({ count: rec.count, amount: 0 });
  } catch (e) {
    if (dbUnavailable(e)) return emptyCountMetric("Follow-up dates are not available yet.");
    return emptyCountMetric("Follow-up dates are not available yet.");
  }
}

export async function loadExceedingPromiseKpi(opts: {
  companyTag?: string;
  tenantId: string | string[];
  scope?: TenantScope;
}): Promise<StripCountMetric> {
  const tenantId = opts.tenantId;
  const ids = Array.isArray(tenantId) ? tenantId : [String(tenantId || "").trim()];
  if (!ids.length || !ids[0]) return emptyCountMetric("Exceeding-promise is not available yet.");
  try {
    const data = await loadOverPromiseWorklist({
      tenantId: tenantId,
      companyTag: opts.companyTag,
      scope: opts.scope,
    });
    return exceedingPromiseMetric(data.summary);
  } catch (e) {
    if (dbUnavailable(e)) return emptyCountMetric("Exceeding-promise is not available yet.");
    return emptyCountMetric("Exceeding-promise is not available yet.");
  }
}

export async function loadCollectionsManagerStrip(opts: {
  companyTag?: string;
  tenantId: string | string[];
  scope?: TenantScope;
}): Promise<CollectionsManagerStripPayload> {
  const companyTag = String(opts.companyTag || "");
  const tenantId = opts.tenantId;
  const ids = Array.isArray(tenantId)
    ? tenantId.map(function (id) { return String(id || "").trim(); }).filter(Boolean)
    : [String(tenantId || "").trim()].filter(Boolean);

  const [agingApi, ptpParts, letterParts, followUpParts, exceedingPromise] = await Promise.all([
    loadAgingFromCollectionsApi(companyTag, opts.scope),
    Promise.all(ids.map(function (id) { return loadOpenPtp(id); })),
    Promise.all(ids.map(function (id) { return loadLettersSent(id); })),
    Promise.all(ids.map(function (id) { return loadOverdueFollowUpsFromStore(id); })),
    loadExceedingPromiseKpi({ companyTag: companyTag, tenantId: tenantId, scope: opts.scope }),
  ]);

  return {
    aging: agingApi || (await loadAgingFromOpenAr(companyTag, opts.scope)),
    openPtp: combineCountMetrics(ptpParts),
    lettersSent: combineCountMetrics(letterParts),
    overdueFollowUps: combineCountMetrics(followUpParts),
    exceedingPromise: exceedingPromise,
  };
}

export async function managerStripResponse(
  request: Request
): Promise<{ ok: true; data: CollectionsManagerStripPayload } | { ok: false; response: NextResponse }> {
  const scoped = await requireCollectionsTenantScope(request);
  if (!scoped.ok) return scoped;
  const data = await loadCollectionsManagerStrip({
    companyTag: scoped.scope.primary.tag,
    tenantId: scoped.scope.tenantIds,
    scope: scoped.scope,
  });
  return { ok: true, data: data };
}

export function managerStripUnauthorizedEmpty(): CollectionsManagerStripPayload {
  return emptyManagerStrip();
}
