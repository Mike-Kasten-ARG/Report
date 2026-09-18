import { loadCollectionsAgingSummary } from "./loadAging";
import { loadCollectionsManagerStrip } from "./loadManagerStrip";
import { loadCollectionTasks } from "./loadTasks";
import {
  COLLECTIONS_ASK_TOOL_NAMES,
  compactAgingForAsk,
  compactKpisForAsk,
  compactTasksForAsk,
} from "./askMike";
import {
  COLLECTIONS_HOME_HREF,
  COLLECTIONS_LETTERS_HREF,
  COLLECTIONS_OVER_PROMISE_HREF,
  COLLECTIONS_TASK_LIST_HREF,
  collectionsLettersHref,
} from "./routes";

type CollectionsAskCtx = {
  companyTag: string | null;
  tenantId?: string | null;
  customer?: string;
  isMaster?: boolean;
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
      "Ask Mike Collections aging dashboard: open AR by days-past-due bucket (0-30, 30-60, 60-90, 90-120, 120+). Master-only.",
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
      },
    },
    run: async function (ctx, args) {
      const denied = masterGate(ctx);
      if (denied) return denied;
      const loaded = await loadCollectionTasks({
        companyTag: String(ctx.companyTag || ""),
        tenantId: String(ctx.tenantId || ""),
        filters: {
          q: argText(args, "q") || argText(args, "customer") || String(ctx.customer || ""),
          agingBucket: argText(args, "aging") || argText(args, "agingBucket"),
          priority: argText(args, "priority"),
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
        tenantId: String(ctx.tenantId || ""),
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
          step("Open Task List", COLLECTIONS_TASK_LIST_HREF),
          step("Open invoices exceeding promise", COLLECTIONS_OVER_PROMISE_HREF),
        ],
      };
    },
  },
];
