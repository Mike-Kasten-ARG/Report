import { loadCollectionsAgingSummary } from "./loadAging";
import { getLetterheadSettings } from "./letterhead";
import { listLetterHistory } from "./letterAssign";
import { listLetterSends } from "./letterSendLedger";
import { listLetterTypeMasters } from "./letterTypeStore";
import { loadCollectionsManagerStrip } from "./loadManagerStrip";
import { loadOverPromiseWorklist } from "./loadOverPromise";
import { loadCollectionTasks } from "./loadTasks";
import { loadFollowUpRows } from "./followUpStore";
import { listExceptions } from "./exceptionStore";
import { listNotes, listPromises } from "./store";
import {
  COLLECTIONS_ASK_TOOL_NAMES,
  compactAgingForAsk,
  compactCalendarForAsk,
  compactCollectorsForAsk,
  compactKpisForAsk,
  compactLetterheadForAsk,
  compactLettersForAsk,
  compactLetterSendsForAsk,
  compactOverPromiseForAsk,
  compactPromisesForAsk,
  compactTasksForAsk,
} from "./askMike";
import { loadCollectorsDesk } from "./loadCollectors";
import {
  COLLECTIONS_COLLECTORS_HREF,
  COLLECTIONS_HOME_HREF,
  COLLECTIONS_LETTERHEAD_HREF,
  COLLECTIONS_LETTER_TYPES_HREF,
  COLLECTIONS_LETTERS_HREF,
  COLLECTIONS_NOTES_HREF,
  COLLECTIONS_OVER_PROMISE_HREF,
  COLLECTIONS_TASK_LIST_HREF,
  collectionsLettersHref,
} from "./routes";
import type { TenantScope } from "../tenant-scope";

type CollectionsAskCtx = {
  companyTag: string | null;
  tenantId?: string | null;
  customer?: string;
  isMaster?: boolean;
  tenantScope?: TenantScope | null;
};

type CollectionsAskToolResult = {
  ok: boolean;
  error?: string;
  data?: unknown;
  sources?: Array<{ label: string; href: string; metric?: string }>;
  nextSteps?: Array<{ label: string; href: string }>;
};

export type CollectionsAskToolDef = {
  name: (typeof COLLECTIONS_ASK_TOOL_NAMES)[number];
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, { type: string; description?: string }>;
    required?: string[];
  };
  run: (ctx: CollectionsAskCtx, args: Record<string, unknown>) => Promise<CollectionsAskToolResult>;
};

function masterGate(ctx: CollectionsAskCtx): CollectionsAskToolResult | null {
  if (!ctx.isMaster) {
    return { ok: false, error: "Collections is master-only." };
  }
  if (!String(ctx.companyTag || "").trim()) {
    return { ok: false, error: "Select a tenant" };
  }
  return null;
}

function requireTenant(ctx: CollectionsAskCtx): CollectionsAskToolResult | null {
  const denied = masterGate(ctx);
  if (denied) return denied;
  if (!String(ctx.tenantId || "").trim()) {
    return { ok: false, error: "Select a tenant" };
  }
  return null;
}

function argText(args: Record<string, unknown>, key: string) {
  const text = String(args[key] == null ? "" : args[key]).trim();
  return text && text !== "all" ? text : "";
}

function src(label: string, href: string, metric?: string): { label: string; href: string; metric?: string } {
  const row: { label: string; href: string; metric?: string } = { label: label, href: href };
  if (metric) row.metric = metric;
  return row;
}

function step(label: string, href: string) {
  return { label: label, href: href };
}

export const COLLECTIONS_ASK_TOOLS: CollectionsAskToolDef[] = [
  {
    name: "get_collections_aging",
    description:
      "Ask Mike Collections aging dashboard: open AR by days-past-due bucket (Current, 1-30, 30-60, 60-90, 90-120, 120+). Who is past due. Master-only.",
    parameters: {
      type: "object",
      properties: {
        customer: { type: "string", description: "Optional customer key or name filter" },
        q: { type: "string", description: "Optional search across customer name / key" },
      },
    },
    run: async function (ctx, args) {
      const denied = masterGate(ctx);
      if (denied) return denied;
      const summary = await loadCollectionsAgingSummary({
        companyTag: String(ctx.companyTag || ""),
        scope: ctx.tenantScope || undefined,
        tenantTags: ctx.tenantScope ? ctx.tenantScope.tenantTags : undefined,
        filters: {
          q: argText(args, "q"),
          customer: argText(args, "customer") || String(ctx.customer || ""),
        },
      });
      const data = compactAgingForAsk(summary);
      return {
        ok: true,
        data: data,
        sources: [src("Collections Aging", COLLECTIONS_HOME_HREF, "days past due by bucket")],
        nextSteps: [
          step("Open Aging Dashboard", COLLECTIONS_HOME_HREF),
          step("Open Letters", COLLECTIONS_LETTERS_HREF),
          step("Open Task List", COLLECTIONS_TASK_LIST_HREF),
        ],
      };
    },
  },
  {
    name: "get_collections_tasks",
    description:
      "Ask Mike Collections Task List: follow-up queue derived from open AR aging, including followUpAt dates. Master-only.",
    parameters: {
      type: "object",
      properties: {
        q: { type: "string", description: "Optional customer search" },
        aging: { type: "string", description: "Optional Task List aging bucket filter" },
        priority: { type: "string", description: "Optional priority: high, medium, normal" },
        owner: { type: "string", description: "Optional collector username or unassigned" },
      },
    },
    run: async function (ctx, args) {
      const denied = masterGate(ctx);
      if (denied) return denied;
      const loaded = await loadCollectionTasks({
        companyTag: String(ctx.companyTag || ""),
        tenantId: ctx.tenantScope ? ctx.tenantScope.tenantIds : String(ctx.tenantId || ""),
        scope: ctx.tenantScope || undefined,
        tenantTags: ctx.tenantScope ? ctx.tenantScope.tenantTags : undefined,
        filters: {
          q: argText(args, "q") || argText(args, "customer") || String(ctx.customer || ""),
          agingBucket: argText(args, "aging") || argText(args, "agingBucket"),
          priority: argText(args, "priority"),
          owner: argText(args, "owner") || argText(args, "collector"),
        },
      });
      const data = compactTasksForAsk(loaded);
      return {
        ok: true,
        data: data,
        sources: [src("Collections Task List", COLLECTIONS_TASK_LIST_HREF, "follow-up queue")],
        nextSteps: [
          step("Open Task List", COLLECTIONS_TASK_LIST_HREF),
          step("Open Aging Dashboard", COLLECTIONS_HOME_HREF),
        ],
      };
    },
  },
  {
    name: "get_collections_kpis",
    description:
      "Collections manager strip: aging $ by bucket, open promise-to-pay, letters sent, overdue follow-ups, invoices exceeding promise. Master-only.",
    parameters: {
      type: "object",
      properties: {},
    },
    run: async function (ctx) {
      const denied = masterGate(ctx);
      if (denied) return denied;
      const strip = await loadCollectionsManagerStrip({
        companyTag: String(ctx.companyTag || ""),
        tenantId: ctx.tenantScope ? ctx.tenantScope.tenantIds : String(ctx.tenantId || ""),
        scope: ctx.tenantScope || undefined,
      });
      const data = compactKpisForAsk(strip);
      const letterHref = data.buckets[0] ? collectionsLettersHref(data.buckets[0].id) : COLLECTIONS_LETTERS_HREF;
      return {
        ok: true,
        data: data,
        sources: [
          src("Collections KPIs", COLLECTIONS_HOME_HREF, "manager strip"),
          src("Collection Letters", letterHref, "letters sent"),
          src("Invoices exceeding promise", COLLECTIONS_OVER_PROMISE_HREF, "open AR exceeds PTP"),
        ],
        nextSteps: [
          step("Open Aging Dashboard", COLLECTIONS_HOME_HREF),
          step("Open Letters", COLLECTIONS_LETTERS_HREF),
          step("Open invoices exceeding promise", COLLECTIONS_OVER_PROMISE_HREF),
        ],
      };
    },
  },
  {
    name: "get_collections_letters",
    description:
      "Collection letter status from assign / print / email history plus the outbound send ledger (recipient, dry-run/mock/skip/block/fail/bounce). Reads history only — does not send blast email. Live bulk send is blocked. Master-only.",
    parameters: {
      type: "object",
      properties: {
        customer: { type: "string", description: "Optional customer id" },
        action: { type: "string", description: "Optional history action: assign, pdf, or email" },
      },
    },
    run: async function (ctx, args) {
      const denied = requireTenant(ctx);
      if (denied) return denied;
      const actionRaw = argText(args, "action").toLowerCase();
      const action = actionRaw === "assign" || actionRaw === "pdf" || actionRaw === "email" ? actionRaw : null;
      const customerId = argText(args, "customer") || String(ctx.customer || "") || null;
      const events = await listLetterHistory({
        tenantId: String(ctx.tenantId || ""),
        filters: {
          customerId: customerId,
          invoiceId: null,
          letterTypeId: null,
          action: action,
          from: null,
          to: null,
          limit: 100,
        },
      });
      const sends = await listLetterSends({
        tenantId: String(ctx.tenantId || ""),
        filters: {
          customerId: customerId,
          invoiceId: null,
          letterTypeId: null,
          status: null,
          from: null,
          to: null,
          limit: 100,
        },
      }).catch(function () {
        return [];
      });
      return {
        ok: true,
        data: {
          ...compactLettersForAsk(events),
          outbound: compactLetterSendsForAsk(sends),
        },
        sources: [src("Collection letter history", COLLECTIONS_LETTERS_HREF, "assign / print / outbound send ledger")],
        nextSteps: [
          step("Open Letters", COLLECTIONS_LETTERS_HREF),
          step("Open letter types", COLLECTIONS_LETTER_TYPES_HREF),
        ],
      };
    },
  },
  {
    name: "get_collections_promises",
    description:
      "Promise-to-pay, collection notes, and open disputes / exceptions (not normal late payment). Who broke PTP, open vs broken amounts, recent notes. Master-only.",
    parameters: {
      type: "object",
      properties: {
        customer: { type: "string", description: "Optional customer id" },
        broken: { type: "string", description: "Set true to only return broken PTP" },
      },
    },
    run: async function (ctx, args) {
      const denied = requireTenant(ctx);
      if (denied) return denied;
      const customer = argText(args, "customer") || String(ctx.customer || "");
      const brokenOnly = /^(1|true|yes|broken)$/i.test(argText(args, "broken"));
      const tenantId = String(ctx.tenantId || "");
      const promises = await listPromises(tenantId, {
        customerId: customer || null,
        broken: brokenOnly,
        limit: 500,
      });
      const notes = await listNotes(tenantId, {
        customerId: customer || null,
        limit: 40,
      });
      const exceptions = await listExceptions(tenantId, {
        customerId: customer || null,
        active: true,
        limit: 200,
      }).catch(function () {
        return [];
      });
      return {
        ok: true,
        data: compactPromisesForAsk(promises, notes, exceptions),
        sources: [
          src("Promise-to-pay", COLLECTIONS_OVER_PROMISE_HREF, "open vs broken PTP"),
          src("Collection notes", COLLECTIONS_NOTES_HREF, "call logs, promise notes, and exceptions"),
        ],
        nextSteps: [
          step("Open invoices exceeding promise", COLLECTIONS_OVER_PROMISE_HREF),
          step("Open notes", COLLECTIONS_NOTES_HREF),
          step("Open Task List", COLLECTIONS_TASK_LIST_HREF),
        ],
      };
    },
  },
  {
    name: "get_collections_over_promise",
    description:
      "Invoices whose open AR exceeds related promise-to-pay, including broken PTPs. Same worklist as /collections/over-promise. Master-only.",
    parameters: {
      type: "object",
      properties: {
        q: { type: "string", description: "Optional customer search" },
      },
    },
    run: async function (ctx, args) {
      const denied = requireTenant(ctx);
      if (denied) return denied;
      const loaded = await loadOverPromiseWorklist({
        tenantId: ctx.tenantScope ? ctx.tenantScope.tenantIds : String(ctx.tenantId || ""),
        companyTag: String(ctx.companyTag || ""),
        tenantTags: ctx.tenantScope ? ctx.tenantScope.tenantTags : undefined,
        scope: ctx.tenantScope || undefined,
      });
      const q = argText(args, "q") || argText(args, "customer") || String(ctx.customer || "");
      let rows = loaded.rows;
      if (q) {
        const needle = q.toLowerCase();
        rows = [];
        for (let i = 0; i < loaded.rows.length; i++) {
          const row = loaded.rows[i];
          const hay = (row.customerId + " " + row.customerName + " " + row.invoiceId).toLowerCase();
          if (hay.indexOf(needle) >= 0) rows.push(row);
        }
      }
      return {
        ok: true,
        data: compactOverPromiseForAsk({
          source: loaded.source,
          promiseCount: loaded.promiseCount,
          summary: loaded.summary,
          rows: rows,
        }),
        sources: [src("Invoices exceeding promise", COLLECTIONS_OVER_PROMISE_HREF, "open AR exceeds PTP")],
        nextSteps: [
          step("Open invoices exceeding promise", COLLECTIONS_OVER_PROMISE_HREF),
          step("Open Letters", COLLECTIONS_LETTERS_HREF),
        ],
      };
    },
  },
  {
    name: "get_collections_letterhead",
    description:
      "Document settings: company sender name, whether a letterhead logo is set, and letter type names (not template bodies). Master-only.",
    parameters: {
      type: "object",
      properties: {},
    },
    run: async function (ctx) {
      const denied = requireTenant(ctx);
      if (denied) return denied;
      const settings = await getLetterheadSettings({ tenantId: String(ctx.tenantId || "") });
      const types = await listLetterTypeMasters({ activeOnly: false, seedFallback: true });
      return {
        ok: true,
        data: compactLetterheadForAsk(settings, types),
        sources: [
          src("Document settings", COLLECTIONS_LETTERHEAD_HREF, "sender and letterhead logo"),
          src("Letter types", COLLECTIONS_LETTER_TYPES_HREF, "template catalog"),
        ],
        nextSteps: [
          step("Open document settings", COLLECTIONS_LETTERHEAD_HREF),
          step("Open letter types", COLLECTIONS_LETTER_TYPES_HREF),
        ],
      };
    },
  },
  {
    name: "get_collections_calendar",
    description:
      "Collections calendar follow-ups: overdue, due today, and upcoming followUpAt dates from the Task List calendar. Master-only.",
    parameters: {
      type: "object",
      properties: {},
    },
    run: async function (ctx) {
      const denied = requireTenant(ctx);
      if (denied) return denied;
      const rows = await loadFollowUpRows(String(ctx.tenantId || ""));
      return {
        ok: true,
        data: compactCalendarForAsk(rows),
        sources: [src("Collections calendar", COLLECTIONS_TASK_LIST_HREF, "followUpAt")],
        nextSteps: [
          step("Open Task List calendar", COLLECTIONS_TASK_LIST_HREF),
          step("Open notes", COLLECTIONS_NOTES_HREF),
        ],
      };
    },
  },
  {
    name: "get_collections_collectors",
    description:
      "Collector ownership: assigned queues, balance by collector, overdue follow-ups, broken promises, and recovery. Reads promise kept/broken/cancelled — does not write PTP. Master-only.",
    parameters: {
      type: "object",
      properties: {
        owner: { type: "string", description: "Optional collector username or unassigned" },
      },
    },
    run: async function (ctx, args) {
      const denied = requireTenant(ctx);
      if (denied) return denied;
      const loaded = await loadCollectorsDesk({
        companyTag: String(ctx.companyTag || ""),
        tenantId: String(ctx.tenantId || ""),
        scope: ctx.tenantScope || undefined,
        owner: argText(args, "owner") || argText(args, "collector"),
      });
      return {
        ok: true,
        data: compactCollectorsForAsk(loaded),
        sources: [src("Collectors", COLLECTIONS_COLLECTORS_HREF, "ownership and recovery")],
        nextSteps: [
          step("Open Collectors", COLLECTIONS_COLLECTORS_HREF),
          step("Open Task List", COLLECTIONS_TASK_LIST_HREF),
        ],
      };
    },
  },
];
