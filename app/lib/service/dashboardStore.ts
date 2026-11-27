/**
 * Dashboard KPIs (A). Queries service_* tables directly — no B/C/D stores.
 * Sold today is filtered to the requested calendar day (prototype bug fix).
 * Open estimates use the top (max) option total; drafts are priced live.
 */

import { roundMoney } from "./pricing";
import { isoDateInTimeZone, monthStartIso, normalizeServiceTimezone, parseServiceIsoDate } from "./calendar";
import { loadServiceSettings } from "./settingsStore";
import {
  loadLiveOptionTotals,
  maxOptionTotal,
  minOptionTotal,
  optionTotalFromSnapOrLive,
} from "./optionValue";
import {
  num,
  numOrNull,
  serviceClientError,
  serviceTenantSql,
  strOrNull,
  type ServiceSql,
} from "./db";
import type {
  EstimateStatus,
  JobPriority,
  JobStatus,
  ServiceDashboard,
  ServiceDashboardEstimateItem,
  ServiceDashboardScheduleItem,
  ServiceDashboardUnassignedItem,
} from "./types";
import { ESTIMATE_STATUSES, JOB_PRIORITIES, JOB_STATUSES } from "./types";

export type LoadDashboardOpts = {
  date?: string | null;
  now?: Date;
};

function asStatus(value: unknown): JobStatus {
  const s = String(value || "");
  for (let i = 0; i < JOB_STATUSES.length; i++) if (JOB_STATUSES[i] === s) return JOB_STATUSES[i];
  return "unassigned";
}

function asEstStatus(value: unknown): EstimateStatus {
  const s = String(value || "");
  for (let i = 0; i < ESTIMATE_STATUSES.length; i++) if (ESTIMATE_STATUSES[i] === s) return ESTIMATE_STATUSES[i];
  return "draft";
}

function asPriority(value: unknown): JobPriority {
  const s = String(value || "");
  for (let i = 0; i < JOB_PRIORITIES.length; i++) if (JOB_PRIORITIES[i] === s) return JOB_PRIORITIES[i];
  return "Normal";
}

export async function loadServiceDashboard(
  sql: ServiceSql,
  tenantId: string,
  opts?: LoadDashboardOpts
): Promise<ServiceDashboard> {
  const settings = await loadServiceSettings(sql, tenantId);
  const timezone = normalizeServiceTimezone(settings.settings.timezone);
  const now = opts && opts.now ? opts.now : new Date();
  const requested = opts && opts.date ? parseServiceIsoDate(opts.date) : null;
  if (opts && opts.date && !requested) throw serviceClientError(400, "Date must be YYYY-MM-DD.");
  const date = requested || isoDateInTimeZone(now, timezone);
  const monthStart = monthStartIso(date);

  const [
    boardRows,
    unassignedCountRows,
    soldRows,
    openRows,
    unpaidRows,
    mtdRows,
    scheduleRows,
    needsRows,
  ] = await Promise.all([
    sql(
      "SELECT j.status, COUNT(*)::int AS n FROM public.service_jobs j WHERE " +
        serviceTenantSql("j", "$1") +
        " AND j.deleted_at IS NULL AND j.status <> 'canceled' " +
        "AND j.scheduled_start IS NOT NULL AND (j.scheduled_start AT TIME ZONE $3)::date = $2::date " +
        "GROUP BY j.status",
      [tenantId, date, timezone]
    ),
    sql(
      "SELECT COUNT(*)::int AS n FROM public.service_jobs j WHERE " +
        serviceTenantSql("j", "$1") +
        " AND j.deleted_at IS NULL AND j.status = 'unassigned'",
      [tenantId]
    ),
    sql(
      "SELECT COUNT(*)::int AS n, COALESCE(SUM(o.snap_total), 0) AS total " +
        "FROM public.service_estimates e " +
        "JOIN public.service_estimate_options o ON o.id = e.sold_option_id AND o.tenant_id = e.tenant_id " +
        "WHERE " +
        serviceTenantSql("e", "$1") +
        " AND e.deleted_at IS NULL AND e.status = 'sold' " +
        "AND (COALESCE(e.signed_at, e.updated_at) AT TIME ZONE $3)::date = $2::date",
      [tenantId, date, timezone]
    ),
    sql(
      "SELECT e.id AS estimate_id, e.number, e.job_id, e.name, e.status, j.number AS job_number, " +
        "c.name AS customer_name, o.id AS option_id, o.snap_total, o.discount_pct " +
        "FROM public.service_estimates e " +
        "JOIN public.service_jobs j ON j.id = e.job_id AND j.tenant_id = e.tenant_id " +
        "JOIN public.service_customers c ON c.id = j.customer_id AND c.tenant_id = e.tenant_id " +
        "JOIN public.service_estimate_options o ON o.estimate_id = e.id AND o.tenant_id = e.tenant_id " +
        "WHERE " +
        serviceTenantSql("e", "$1") +
        " AND e.deleted_at IS NULL AND e.status IN ('draft', 'presented') " +
        "ORDER BY e.number DESC, o.sort_order ASC, o.created_at ASC",
      [tenantId]
    ),
    sql(
      "SELECT COUNT(*)::int AS n, COALESCE(SUM(i.total - i.paid_total), 0) AS total FROM public.service_invoices i WHERE " +
        serviceTenantSql("i", "$1") +
        " AND i.voided_at IS NULL AND i.status IN ('unpaid', 'partial')",
      [tenantId]
    ),
    sql(
      "SELECT COUNT(*)::int AS n, COALESCE(SUM(i.total), 0) AS invoiced, COALESCE(SUM(i.paid_total), 0) AS collected " +
        "FROM public.service_invoices i WHERE " +
        serviceTenantSql("i", "$1") +
        " AND i.voided_at IS NULL AND i.status NOT IN ('draft', 'void') " +
        "AND i.invoice_date >= $2::date AND i.invoice_date <= $3::date",
      [tenantId, monthStart, date]
    ),
    sql(
      "SELECT j.id AS job_id, j.number, j.scheduled_start, j.duration_hours, j.summary, j.status, " +
        "j.technician_id, c.name AS customer_name, t.name AS technician_name, t.initials AS technician_initials, " +
        "t.color_hue AS technician_hue " +
        "FROM public.service_jobs j " +
        "JOIN public.service_customers c ON c.id = j.customer_id AND c.tenant_id = j.tenant_id " +
        "LEFT JOIN public.service_technicians t ON t.id = j.technician_id AND t.tenant_id = j.tenant_id " +
        "WHERE " +
        serviceTenantSql("j", "$1") +
        " AND j.deleted_at IS NULL AND j.status <> 'canceled' " +
        "AND j.scheduled_start IS NOT NULL AND (j.scheduled_start AT TIME ZONE $3)::date = $2::date " +
        "ORDER BY j.scheduled_start ASC, j.number ASC",
      [tenantId, date, timezone]
    ),
    sql(
      "SELECT j.id AS job_id, j.number, j.summary, j.priority, j.duration_hours, c.name AS customer_name " +
        "FROM public.service_jobs j " +
        "JOIN public.service_customers c ON c.id = j.customer_id AND c.tenant_id = j.tenant_id " +
        "WHERE " +
        serviceTenantSql("j", "$1") +
        " AND j.deleted_at IS NULL AND j.status = 'unassigned' " +
        "ORDER BY CASE j.priority WHEN 'Urgent' THEN 0 WHEN 'High' THEN 1 ELSE 2 END, j.created_at ASC",
      [tenantId]
    ),
  ]);

  let boardCount = 0;
  let boardDone = 0;
  for (let i = 0; i < boardRows.length; i++) {
    const n = num(boardRows[i].n);
    boardCount += n;
    const st = asStatus(boardRows[i].status);
    if (st === "done" || st === "invoiced") boardDone += n;
  }

  const liveNeeded: { optionId: string; discountPct: unknown }[] = [];
  const seenLive = new Set<string>();
  for (let i = 0; i < openRows.length; i++) {
    if (numOrNull(openRows[i].snap_total) != null) continue;
    const optionId = String(openRows[i].option_id);
    if (seenLive.has(optionId)) continue;
    seenLive.add(optionId);
    liveNeeded.push({ optionId: optionId, discountPct: openRows[i].discount_pct });
  }
  const liveTotals = await loadLiveOptionTotals(sql, tenantId, liveNeeded, {
    laborRate: settings.settings.laborRate,
    laborCost: settings.settings.laborCost,
    taxRate: settings.settings.taxRate,
    targetMargin: settings.settings.targetMargin,
  });

  type OpenGroup = {
    estimateId: string;
    number: number;
    jobId: string;
    jobNumber: number;
    customerName: string;
    name: string;
    status: EstimateStatus;
    totals: number[];
  };
  const openOrder: string[] = [];
  const openById = new Map<string, OpenGroup>();
  for (let i = 0; i < openRows.length; i++) {
    const r = openRows[i];
    const id = String(r.estimate_id);
    let g = openById.get(id);
    if (!g) {
      g = {
        estimateId: id,
        number: num(r.number),
        jobId: String(r.job_id),
        jobNumber: num(r.job_number),
        customerName: String(r.customer_name || ""),
        name: String(r.name || ""),
        status: asEstStatus(r.status),
        totals: [],
      };
      openById.set(id, g);
      openOrder.push(id);
    }
    g.totals.push(optionTotalFromSnapOrLive(r.snap_total, liveTotals.get(String(r.option_id))));
  }
  let openTotal = 0;
  const waitingEstimates: ServiceDashboardEstimateItem[] = [];
  for (let i = 0; i < openOrder.length; i++) {
    const g = openById.get(openOrder[i]);
    if (!g) continue;
    const max = maxOptionTotal(g.totals);
    const min = minOptionTotal(g.totals);
    openTotal += max;
    waitingEstimates.push({
      estimateId: g.estimateId,
      number: g.number,
      jobId: g.jobId,
      jobNumber: g.jobNumber,
      customerName: g.customerName,
      name: g.name,
      status: g.status,
      optionCount: g.totals.length,
      minTotal: min,
      maxTotal: max,
    });
  }

  const invoiceCount = num(mtdRows[0] && mtdRows[0].n);
  const invoiceSum = num(mtdRows[0] && mtdRows[0].invoiced);
  const avgTicket = invoiceCount > 0 ? roundMoney(invoiceSum / invoiceCount) : 0;

  const schedule: ServiceDashboardScheduleItem[] = [];
  for (let i = 0; i < scheduleRows.length; i++) {
    const r = scheduleRows[i];
    schedule.push({
      jobId: String(r.job_id),
      number: num(r.number),
      scheduledStart: r.scheduled_start == null ? null : String(r.scheduled_start),
      durationHours: num(r.duration_hours),
      customerName: String(r.customer_name || ""),
      summary: String(r.summary || ""),
      technicianId: strOrNull(r.technician_id),
      technicianName: strOrNull(r.technician_name),
      technicianInitials: strOrNull(r.technician_initials),
      technicianHue: r.technician_hue == null || r.technician_hue === "" ? null : num(r.technician_hue),
      status: asStatus(r.status),
    });
  }

  const needsTech: ServiceDashboardUnassignedItem[] = [];
  for (let i = 0; i < needsRows.length; i++) {
    const r = needsRows[i];
    needsTech.push({
      jobId: String(r.job_id),
      number: num(r.number),
      customerName: String(r.customer_name || ""),
      summary: String(r.summary || ""),
      priority: asPriority(r.priority),
      durationHours: num(r.duration_hours),
    });
  }

  return {
    date: date,
    timezone: timezone,
    tiles: {
      jobsOnBoard: {
        count: boardCount,
        done: boardDone,
        unassigned: num(unassignedCountRows[0] && unassignedCountRows[0].n),
      },
      soldToday: {
        total: roundMoney(num(soldRows[0] && soldRows[0].total)),
        count: num(soldRows[0] && soldRows[0].n),
      },
      openEstimates: {
        total: roundMoney(openTotal),
        count: openOrder.length,
      },
      unpaidInvoices: {
        total: roundMoney(num(unpaidRows[0] && unpaidRows[0].total)),
        count: num(unpaidRows[0] && unpaidRows[0].n),
        avgTicket: avgTicket,
      },
      revenueMtd: {
        invoiced: roundMoney(num(mtdRows[0] && mtdRows[0].invoiced)),
        collected: roundMoney(num(mtdRows[0] && mtdRows[0].collected)),
      },
    },
    schedule: schedule,
    waitingEstimates: waitingEstimates,
    needsTech: needsTech,
  };
}
