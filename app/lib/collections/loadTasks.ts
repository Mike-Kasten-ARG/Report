import { getSql } from "../db";
import { mergeFollowUpTasks } from "./createTask";
import { applyFollowUps } from "./followUp";
import { loadFollowUpRows } from "./followUpStore";
import {
  COLLECTIONS_TASK_NOTE,
  filterCollectionTasks,
  summarizeCollectionTasks,
  tasksFromArAging,
  type ArAgingCustomerRow,
  type CollectionTask,
  type CollectionTaskFilters,
  type CollectionTaskSummary,
} from "./tasks";

export type CollectionTaskListResult = {
  tasks: CollectionTask[];
  summary: CollectionTaskSummary;
  source: "ar-aging" | "follow-up" | "empty";
  note: string;
  agingUnavailable?: boolean;
  error?: string;
};

function asRow(raw: Record<string, unknown>): ArAgingCustomerRow {
  return {
    customerKey: String(raw.customer_key || ""),
    customerName: String(raw.customer_name || ""),
    balance: Number(raw.balance) || 0,
    overdueBalance: Number(raw.overdue_balance) || 0,
    invoiceCount: Number(raw.invoice_count) || 0,
    overdueInvoiceCount: Number(raw.overdue_invoice_count) || 0,
    daysPastDue: Number(raw.days_past_due) || 0,
    oldestDueDate: raw.oldest_due_date ? String(raw.oldest_due_date) : null,
    newestInvoiceDate: raw.newest_invoice_date ? String(raw.newest_invoice_date) : null,
    salesman: String(raw.salesman || ""),
    branch: String(raw.branch || ""),
    current: Number(raw.current_amt) || 0,
    due_1_30: Number(raw.due_1_30) || 0,
    due_31_60: Number(raw.due_31_60) || 0,
    due_61_90: Number(raw.due_61_90) || 0,
    due_91_150: Number(raw.due_91_150) || 0,
    due_150_plus: Number(raw.due_150_plus) || 0,
  };
}

async function stampAndMergeFollowUps(agingTasks: CollectionTask[], tenantId?: string): Promise<CollectionTask[]> {
  const id = String(tenantId || "").trim();
  if (!id) return agingTasks;
  const rows = await loadFollowUpRows(id);
  const byTaskId: Record<string, string> = {};
  for (let i = 0; i < rows.length; i++) byTaskId[rows[i].taskId] = rows[i].followUpAt;
  const stamped = applyFollowUps(agingTasks, byTaskId);
  return mergeFollowUpTasks(stamped, rows);
}

export async function loadCollectionTasks(opts: {
  companyTag: string;
  tenantId?: string;
  filters?: CollectionTaskFilters;
}): Promise<CollectionTaskListResult> {
  const companyTag = String(opts.companyTag || "").trim() || null;
  const empty: CollectionTaskListResult = {
    tasks: [],
    summary: summarizeCollectionTasks([]),
    source: "empty",
    note: COLLECTIONS_TASK_NOTE,
  };
  const AGING_UNAVAILABLE_NOTE =
    " Open AR aging is not available yet. Create a follow-up task with a customer # and date.";
  const AGING_BUDGET_MS = 8000;

  async function withFollowUps(
    agingTasks: CollectionTask[],
    extras?: { agingUnavailable?: boolean }
  ): Promise<CollectionTaskListResult> {
    const merged = await stampAndMergeFollowUps(agingTasks, opts.tenantId);
    const tasks = filterCollectionTasks(merged, opts.filters || {});
    const agingCount = agingTasks.length;
    let source: CollectionTaskListResult["source"] = "empty";
    if (agingCount) source = "ar-aging";
    else if (merged.length) source = "follow-up";
    const unavailable = extras && extras.agingUnavailable ? true : undefined;
    return {
      tasks: tasks,
      summary: summarizeCollectionTasks(tasks),
      source: source,
      note: COLLECTIONS_TASK_NOTE + (unavailable ? AGING_UNAVAILABLE_NOTE : ""),
      agingUnavailable: unavailable,
    };
  }

  function loadAgingTasks(): Promise<CollectionTask[]> {
    const sql = getSql();
    return sql`
      SELECT
        x.customer_key,
        x.customer_name,
        x.balance,
        x.overdue_balance,
        x.invoice_count,
        x.overdue_invoice_count,
        x.days_past_due,
        x.oldest_due_date,
        x.newest_invoice_date,
        x.salesman,
        x.branch,
        x.current_amt,
        x.due_1_30,
        x.due_31_60,
        x.due_61_90,
        x.due_91_150,
        x.due_150_plus
      FROM (
        SELECT
          COALESCE(NULLIF(TRIM(ar.cust_num), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer_key,
          MAX(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(ar.shipto), ''), NULLIF(TRIM(ar.cust_num), ''), 'Unknown')) as customer_name,
          COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as balance,
          COALESCE(SUM(CASE
            WHEN due_date IS NOT NULL AND due_date < CURRENT_DATE
            THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0)
            ELSE 0
          END), 0) as overdue_balance,
          COUNT(*)::int as invoice_count,
          COALESCE(SUM(CASE WHEN due_date IS NOT NULL AND due_date < CURRENT_DATE THEN 1 ELSE 0 END), 0)::int as overdue_invoice_count,
          COALESCE(MAX(CASE WHEN due_date IS NOT NULL AND due_date < CURRENT_DATE THEN CURRENT_DATE - due_date ELSE 0 END), 0)::int as days_past_due,
          MIN(due_date) as oldest_due_date,
          MAX(inv_date) as newest_invoice_date,
          MAX(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), NULLIF(TRIM(ar.slsmn), ''), 'Unknown')) as salesman,
          MAX(COALESCE(NULLIF(TRIM(ar.branch), ''), NULLIF(TRIM(h.branch), ''), 'Unknown')) as branch,
          COALESCE(SUM(CASE
            WHEN due_date IS NULL OR due_date >= CURRENT_DATE
            THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0)
            ELSE 0
          END), 0) as current_amt,
          COALESCE(SUM(CASE
            WHEN due_date IS NOT NULL AND due_date < CURRENT_DATE AND (CURRENT_DATE - due_date) <= 30
            THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0)
            ELSE 0
          END), 0) as due_1_30,
          COALESCE(SUM(CASE
            WHEN due_date IS NOT NULL AND (CURRENT_DATE - due_date) > 30 AND (CURRENT_DATE - due_date) <= 60
            THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0)
            ELSE 0
          END), 0) as due_31_60,
          COALESCE(SUM(CASE
            WHEN due_date IS NOT NULL AND (CURRENT_DATE - due_date) > 60 AND (CURRENT_DATE - due_date) <= 90
            THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0)
            ELSE 0
          END), 0) as due_61_90,
          COALESCE(SUM(CASE
            WHEN due_date IS NOT NULL AND (CURRENT_DATE - due_date) > 90 AND (CURRENT_DATE - due_date) <= 150
            THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0)
            ELSE 0
          END), 0) as due_91_150,
          COALESCE(SUM(CASE
            WHEN due_date IS NOT NULL AND (CURRENT_DATE - due_date) > 150
            THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0)
            ELSE 0
          END), 0) as due_150_plus
        FROM (
          SELECT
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
              ELSE NULL
            END as inv_date,
            CASE
              WHEN NULLIF(TRIM(ar.due_date), '') IS NULL THEN NULL
              WHEN TRIM(ar.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ar.due_date)::timestamp::date
              WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              ELSE NULL
            END as due_date
          FROM public.nte_accounting_open_ar ar
          WHERE 1=1
            AND (${companyTag}::text IS NULL OR TRIM(ar.tenant_id::text) = ${companyTag})
        ) ar
        LEFT JOIN public.nte_invoice_h h
          ON NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(ar.invoice_num), '')
          AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        GROUP BY 1
      ) x
      WHERE x.balance > 0
      ORDER BY x.days_past_due DESC, x.overdue_balance DESC
      LIMIT 500
    `.then(function (rows: unknown[]) {
      const mapped: ArAgingCustomerRow[] = [];
      for (let i = 0; i < rows.length; i++) {
        mapped.push(asRow(rows[i] as Record<string, unknown>));
      }
      return tasksFromArAging(mapped);
    });
  }

  // Start follow-ups immediately so a hung aging query does not block the calendar.
  const followUpsStarted = stampAndMergeFollowUps([], opts.tenantId);
  let agingTimer: ReturnType<typeof setTimeout> | undefined;

  try {
    const agingTasks = await Promise.race([
      loadAgingTasks(),
      new Promise<CollectionTask[]>(function (_, reject) {
        agingTimer = setTimeout(function () {
          reject(new Error("aging-timeout"));
        }, AGING_BUDGET_MS);
      }),
    ]);
    if (agingTimer) clearTimeout(agingTimer);
    return await withFollowUps(agingTasks);
  } catch {
    if (agingTimer) clearTimeout(agingTimer);
    try {
      const merged = await followUpsStarted;
      const tasks = filterCollectionTasks(merged, opts.filters || {});
      return {
        tasks: tasks,
        summary: summarizeCollectionTasks(tasks),
        source: merged.length ? "follow-up" : "empty",
        note: COLLECTIONS_TASK_NOTE + AGING_UNAVAILABLE_NOTE,
        agingUnavailable: true,
      };
    } catch {
      return {
        ...empty,
        agingUnavailable: true,
        note: COLLECTIONS_TASK_NOTE + AGING_UNAVAILABLE_NOTE,
      };
    }
  }
}
