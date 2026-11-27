/**
 * Reports (A). Repair vs replace from estimate lines; revenue / close rate / by-tech from invoices.
 * Values use snap_price (price lock) and roundMoney. No B/C/D stores.
 */

import { roundMoney, roundPercent1 } from "./pricing";
import { isoDateInTimeZone, monthStartIso, normalizeServiceTimezone, parseServiceIsoDate } from "./calendar";
import { loadServiceSettings } from "./settingsStore";
import { num, serviceClientError, serviceTenantSql, strOrNull, type ServiceSql } from "./db";
import type { ServiceRepairReplaceBucket, ServiceReports } from "./types";

export type LoadReportsOpts = {
  from?: string | null;
  to?: string | null;
  now?: Date;
};

function emptyBucket(): ServiceRepairReplaceBucket {
  return { lines: 0, value: 0 };
}

export async function loadServiceReports(
  sql: ServiceSql,
  tenantId: string,
  opts?: LoadReportsOpts
): Promise<ServiceReports> {
  const settings = await loadServiceSettings(sql, tenantId);
  const timezone = normalizeServiceTimezone(settings.settings.timezone);
  const now = opts && opts.now ? opts.now : new Date();
  const today = isoDateInTimeZone(now, timezone);
  const fromRaw = opts && opts.from ? parseServiceIsoDate(opts.from) : null;
  const toRaw = opts && opts.to ? parseServiceIsoDate(opts.to) : null;
  if (opts && opts.from && !fromRaw) throw serviceClientError(400, "From date must be YYYY-MM-DD.");
  if (opts && opts.to && !toRaw) throw serviceClientError(400, "To date must be YYYY-MM-DD.");
  let from = fromRaw || monthStartIso(today);
  let to = toRaw || today;
  if (from > to) {
    const swap = from;
    from = to;
    to = swap;
  }

  const [lineRows, revenueRows, closeRows, techRows] = await Promise.all([
    sql(
      "SELECT el.mode, e.status, e.sold_option_id, o.id AS option_id, el.snap_price " +
        "FROM public.service_estimate_lines el " +
        "JOIN public.service_estimate_options o ON o.id = el.option_id AND o.tenant_id = el.tenant_id " +
        "JOIN public.service_estimates e ON e.id = o.estimate_id AND e.tenant_id = el.tenant_id " +
        "WHERE " +
        serviceTenantSql("el", "$1") +
        " AND e.deleted_at IS NULL AND e.status IN ('presented', 'sold', 'declined') " +
        " AND el.kind = 'assembly' AND el.mode IN ('full', 'repair') " +
        "AND (COALESCE(e.presented_at, e.signed_at, e.declined_at) AT TIME ZONE $4)::date >= $2::date " +
        "AND (COALESCE(e.presented_at, e.signed_at, e.declined_at) AT TIME ZONE $4)::date <= $3::date",
      [tenantId, from, to, timezone]
    ),
    sql(
      "SELECT COUNT(*)::int AS n, COALESCE(SUM(i.total), 0) AS invoiced, COALESCE(SUM(i.paid_total), 0) AS collected " +
        "FROM public.service_invoices i WHERE " +
        serviceTenantSql("i", "$1") +
        " AND i.voided_at IS NULL AND i.status NOT IN ('draft', 'void') " +
        "AND i.invoice_date >= $2::date AND i.invoice_date <= $3::date",
      [tenantId, from, to]
    ),
    sql(
      "SELECT e.status, COUNT(*)::int AS n FROM public.service_estimates e WHERE " +
        serviceTenantSql("e", "$1") +
        " AND e.deleted_at IS NULL AND e.status IN ('presented', 'sold', 'declined') " +
        "AND (COALESCE(e.presented_at, e.signed_at, e.declined_at, e.updated_at) AT TIME ZONE $4)::date >= $2::date " +
        "AND (COALESCE(e.presented_at, e.signed_at, e.declined_at, e.updated_at) AT TIME ZONE $4)::date <= $3::date " +
        "GROUP BY e.status",
      [tenantId, from, to, timezone]
    ),
    sql(
      "SELECT j.technician_id, t.name, COALESCE(SUM(i.total), 0) AS invoiced, COUNT(DISTINCT i.job_id)::int AS jobs " +
        "FROM public.service_invoices i " +
        "LEFT JOIN public.service_jobs j ON j.id = i.job_id AND j.tenant_id = i.tenant_id " +
        "LEFT JOIN public.service_technicians t ON t.id = j.technician_id AND t.tenant_id = i.tenant_id " +
        "WHERE " +
        serviceTenantSql("i", "$1") +
        " AND i.voided_at IS NULL AND i.status NOT IN ('draft', 'void') " +
        "AND i.invoice_date >= $2::date AND i.invoice_date <= $3::date " +
        "GROUP BY j.technician_id, t.name " +
        "ORDER BY invoiced DESC, t.name ASC NULLS LAST",
      [tenantId, from, to]
    ),
  ]);

  const replacementsQuoted = emptyBucket();
  const repairsQuoted = emptyBucket();
  const replacementsSold = emptyBucket();
  const repairsSold = emptyBucket();
  for (let i = 0; i < lineRows.length; i++) {
    const r = lineRows[i];
    const st = String(r.status);
    if (st !== "presented" && st !== "sold" && st !== "declined") continue;
    const bucket = String(r.mode) === "full" ? replacementsQuoted : repairsQuoted;
    bucket.lines += 1;
    bucket.value = roundMoney(bucket.value + num(r.snap_price));
    const sold = String(r.status) === "sold" && r.sold_option_id && String(r.sold_option_id) === String(r.option_id);
    if (sold) {
      const soldBucket = String(r.mode) === "full" ? replacementsSold : repairsSold;
      soldBucket.lines += 1;
      soldBucket.value = roundMoney(soldBucket.value + num(r.snap_price));
    }
  }

  const invoiceCount = num(revenueRows[0] && revenueRows[0].n);
  const invoiced = roundMoney(num(revenueRows[0] && revenueRows[0].invoiced));
  const collected = roundMoney(num(revenueRows[0] && revenueRows[0].collected));

  let presented = 0;
  let sold = 0;
  let declined = 0;
  for (let i = 0; i < closeRows.length; i++) {
    const st = String(closeRows[i].status);
    const n = num(closeRows[i].n);
    if (st === "presented") presented += n;
    else if (st === "sold") sold += n;
    else if (st === "declined") declined += n;
  }
  const closeDenom = presented + sold + declined;
  const rate = closeDenom > 0 ? roundPercent1((sold / closeDenom) * 100) : 0;

  const revenueByTech: ServiceReports["revenueByTech"] = [];
  for (let i = 0; i < techRows.length; i++) {
    const r = techRows[i];
    revenueByTech.push({
      technicianId: strOrNull(r.technician_id),
      name: strOrNull(r.name) || "Unassigned",
      invoiced: roundMoney(num(r.invoiced)),
      jobs: num(r.jobs),
    });
  }

  return {
    from: from,
    to: to,
    repairVsReplace: {
      replacementsQuoted: replacementsQuoted,
      repairsQuoted: repairsQuoted,
      replacementsSold: replacementsSold,
      repairsSold: repairsSold,
    },
    revenue: {
      invoiced: invoiced,
      collected: collected,
      invoiceCount: invoiceCount,
      avgTicket: invoiceCount > 0 ? roundMoney(invoiced / invoiceCount) : 0,
    },
    closeRate: { presented: presented, sold: sold, declined: declined, rate: rate },
    revenueByTech: revenueByTech,
  };
}
