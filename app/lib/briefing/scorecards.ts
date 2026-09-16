import { GET as getCustomerScorecard } from "../../api/customer-scorecard/route";
import { GET as getSalesScorecard } from "../../api/sales-scorecard/route";
import { GET as getSalespersonScorecard } from "../../api/salesperson-scorecard/route";
import { GET as getVendorScorecard } from "../../api/vendor-scorecard/route";
import { internalBriefRequest } from "../auth/sessionTenant";
import { CUSTOMER_SCORE_METRICS } from "../customerScorecard";
import { SALES_SCORE_METRICS } from "../salesScorecard";
import { SALESPERSON_SCORE_METRICS } from "../salespersonScorecard";
import { VENDOR_SCORE_METRICS } from "../vendorScorecard";
import type {
  BriefContext,
  BriefSection,
  ScorecardBriefEntry,
  ScorecardBriefMeta,
} from "./types";

const SALES_HREF = "/executive-scorecards/sales";
const SALESPERSON_HREF = "/executive-scorecards/salesperson";
const CUSTOMER_HREF = "/executive-scorecards/customer";
const VENDOR_HREF = "/executive-scorecards/vendor";

async function readHandlerJson(handler: (req: Request) => Promise<Response>, req: Request) {
  const res = await handler(req);
  const data = await res.json();
  if (!res.ok || (data && data.error)) {
    throw new Error((data && data.error) || "Scorecard request failed");
  }
  return data;
}

function handlerRequest(ctx: BriefContext, path: string) {
  const search = ctx.search && ctx.search !== "?" ? (ctx.search.charAt(0) === "?" ? ctx.search : "?" + ctx.search) : "";
  return internalBriefRequest(ctx.request, path + search, ctx.companyTag);
}

function numOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function fmtScore(value: number | null) {
  if (value == null) return "n/a";
  return value.toFixed(1);
}

function fmtDelta(value: number | null) {
  if (value == null) return "n/a";
  const sign = value > 0 ? "+" : "";
  return sign + value.toFixed(1) + " pts";
}

function fmtPct(value: number | null) {
  if (value == null) return "n/a";
  const sign = value > 0 ? "+" : "";
  return sign + value.toFixed(1) + "%";
}

function money(value: number) {
  const abs = Math.abs(value || 0);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1000000) return sign + "$" + (abs / 1000000).toFixed(2) + "M";
  if (abs >= 1000) return sign + "$" + (abs / 1000).toFixed(0) + "K";
  return sign + "$" + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

async function salesBriefSection(ctx: BriefContext): Promise<BriefSection> {
  const data = await readHandlerJson(getSalesScorecard, handlerRequest(ctx, "/api/sales-scorecard"));
  const score = numOrNull(data && data.score);
  const grade = data && data.grade ? String(data.grade) : undefined;
  const delta = numOrNull(data && data.mom && data.mom.delta);
  const bullets: string[] = [];
  const metrics = (data && data.metrics) || {};
  for (let i = 0; i < SALES_SCORE_METRICS.length; i++) {
    const meta = SALES_SCORE_METRICS[i];
    const row = metrics[meta.id];
    if (!row) continue;
    const current = numOrNull(row.current);
    const yoy = numOrNull(row.yoyPct);
    let currentLabel = "n/a";
    if (current != null) {
      if (meta.id === "gpPct") currentLabel = current.toFixed(1) + "%";
      else if (meta.id === "customers") currentLabel = Math.round(current).toLocaleString("en-US");
      else currentLabel = money(current);
    }
    let yoyLabel = "n/a YoY";
    if (yoy != null) {
      const sign = yoy > 0 ? "+" : "";
      yoyLabel = meta.id === "gpPct" ? sign + yoy.toFixed(1) + " pts YoY" : fmtPct(yoy) + " YoY";
    }
    bullets.push(meta.short + " " + currentLabel + " (" + yoyLabel + ")");
  }
  const summary =
    "YTD sales grade " +
    (grade || "—") +
    " (" +
    fmtScore(score) +
    "/100). MoM " +
    fmtDelta(delta) +
    ".";
  return {
    title: "Sales Scorecard",
    grade: grade,
    score: score,
    delta: delta,
    summary: summary,
    href: SALES_HREF,
    bullets: bullets,
  };
}

async function customerBriefSection(ctx: BriefContext): Promise<BriefSection> {
  const data = await readHandlerJson(
    getCustomerScorecard,
    handlerRequest(ctx, "/api/customer-scorecard")
  );
  const selected = data && data.selected;
  if (!selected) {
    return {
      title: "Customer Scorecard",
      summary: "No customer book to score for this window — open the scorecard to pick an account.",
      href: CUSTOMER_HREF,
      bullets: ["Portfolio default: top account by sales this window."],
    };
  }
  const score = numOrNull(selected.score);
  const delta = numOrNull(data && data.mom && data.mom.delta);
  const name = String(selected.name || selected.cust || "Top account");
  const cust = String(selected.cust || "");
  const rank = numOrNull(selected.rank);
  const peers = numOrNull(data && data.peers);
  const bullets: string[] = [];
  bullets.push(
    "Default view is the top account by sales this window (" +
      name +
      (cust ? " · " + cust : "") +
      ")."
  );
  if (rank != null && peers != null) {
    bullets.push("Rank " + String(Math.round(rank)) + " of " + String(Math.round(peers)) + " scored peers.");
  }
  const growthPct = numOrNull(selected.growthPct);
  if (growthPct != null) bullets.push("YTD vs LYTD " + fmtPct(growthPct) + ".");
  const metrics = selected.metrics || {};
  for (let i = 0; i < CUSTOMER_SCORE_METRICS.length; i++) {
    const meta = CUSTOMER_SCORE_METRICS[i];
    const row = metrics[meta.id];
    if (!row || row.score == null) continue;
    bullets.push(meta.short + " contribution score " + fmtScore(numOrNull(row.score)) + ".");
  }
  const href = cust ? CUSTOMER_HREF + "?customer=" + encodeURIComponent(cust) : CUSTOMER_HREF;
  const summary =
    name +
    " scores " +
    fmtScore(score) +
    "/100" +
    (rank != null ? " (rank " + String(Math.round(rank)) + ")" : "") +
    ". MoM " +
    fmtDelta(delta) +
    ".";
  return {
    title: "Customer Scorecard",
    score: score,
    delta: delta,
    summary: summary,
    href: href,
    bullets: bullets.slice(0, 6),
  };
}

async function vendorBriefSection(ctx: BriefContext): Promise<BriefSection> {
  const data = await readHandlerJson(getVendorScorecard, handlerRequest(ctx, "/api/vendor-scorecard"));
  const selected = data && data.selected;
  if (!selected) {
    return {
      title: "Vendor Scorecard",
      summary: "No vendor book to score for this window — open the scorecard to pick a supplier.",
      href: VENDOR_HREF,
      bullets: ["Portfolio default: top vendor by sales this window."],
    };
  }
  const score = numOrNull(selected.score);
  const delta = numOrNull(data && data.mom && data.mom.delta);
  const name = String(selected.name || selected.vendor || "Top vendor");
  const vendor = String(selected.vendor || "");
  const rank = numOrNull(selected.rank);
  const peers = numOrNull(data && data.peers);
  const bullets: string[] = [];
  bullets.push(
    "Default view is the top vendor by sales this window (" +
      name +
      (vendor ? " · " + vendor : "") +
      ")."
  );
  if (rank != null && peers != null) {
    bullets.push("Rank " + String(Math.round(rank)) + " of " + String(Math.round(peers)) + " scored peers.");
  }
  const growthPct = numOrNull(selected.growthPct);
  if (growthPct != null) bullets.push("YTD vs LYTD " + fmtPct(growthPct) + ".");
  const metrics = selected.metrics || {};
  for (let i = 0; i < VENDOR_SCORE_METRICS.length; i++) {
    const meta = VENDOR_SCORE_METRICS[i];
    const row = metrics[meta.id];
    if (!row || row.contribution == null) continue;
    bullets.push(meta.short + " contribution " + fmtScore(numOrNull(row.contribution)) + " pts.");
  }
  const href = vendor ? VENDOR_HREF + "?vendor=" + encodeURIComponent(vendor) : VENDOR_HREF;
  const summary =
    name +
    " scores " +
    fmtScore(score) +
    "/100" +
    (rank != null ? " (rank " + String(Math.round(rank)) + ")" : "") +
    ". MoM " +
    fmtDelta(delta) +
    ".";
  return {
    title: "Vendor Scorecard",
    score: score,
    delta: delta,
    summary: summary,
    href: href,
    bullets: bullets.slice(0, 6),
  };
}

async function salespersonBriefSection(ctx: BriefContext): Promise<BriefSection> {
  const data = await readHandlerJson(
    getSalespersonScorecard,
    handlerRequest(ctx, "/api/salesperson-scorecard")
  );
  const selected = data && data.selected;
  if (!selected) {
    return {
      title: "Salesperson Scorecard",
      summary: "No salesperson book to score for this window — open the scorecard to pick a rep.",
      href: SALESPERSON_HREF,
      bullets: ["Portfolio default: top salesperson by sales this window."],
    };
  }
  const score = numOrNull(selected.score);
  const delta = numOrNull(data && data.mom && data.mom.delta);
  const name = String(selected.name || selected.salesman || "Top salesperson");
  const salesman = String(selected.salesman || "");
  const rank = numOrNull(selected.rank);
  const peers = numOrNull(data && data.peers);
  const bullets: string[] = [];
  bullets.push(
    "Default view is the top salesperson by sales this window (" +
      name +
      (salesman && salesman !== name ? " · " + salesman : "") +
      ")."
  );
  if (rank != null && peers != null) {
    bullets.push("Rank " + String(Math.round(rank)) + " of " + String(Math.round(peers)) + " scored peers.");
  }
  const growthPct = numOrNull(selected.growthPct);
  if (growthPct != null) bullets.push("YTD vs LYTD " + fmtPct(growthPct) + ".");
  const metrics = selected.metrics || {};
  for (let i = 0; i < SALESPERSON_SCORE_METRICS.length; i++) {
    const meta = SALESPERSON_SCORE_METRICS[i];
    const row = metrics[meta.id];
    if (!row || row.contribution == null) continue;
    bullets.push(meta.short + " contribution " + fmtScore(numOrNull(row.contribution)) + " pts.");
  }
  const href = salesman ? SALESPERSON_HREF + "?salesperson=" + encodeURIComponent(salesman) : SALESPERSON_HREF;
  const summary =
    name +
    " scores " +
    fmtScore(score) +
    "/100" +
    (rank != null ? " (rank " + String(Math.round(rank)) + ")" : "") +
    ". MoM " +
    fmtDelta(delta) +
    ".";
  return {
    title: "Salesperson Scorecard",
    score: score,
    delta: delta,
    summary: summary,
    href: href,
    bullets: bullets.slice(0, 6),
  };
}

const SCORECARD_BRIEF_REGISTRY: ScorecardBriefEntry[] = [
  {
    id: "sales",
    label: "Sales Scorecard",
    description: "YTD sales grade, mix metrics, and month-over-month score delta.",
    href: SALES_HREF,
    enabledByDefault: true,
    getBriefSection: salesBriefSection,
  },
  {
    id: "salesperson",
    label: "Salesperson Scorecard",
    description: "Top salesperson by sales this window, with peer score, rank, and mix metrics.",
    href: SALESPERSON_HREF,
    enabledByDefault: false,
    getBriefSection: salespersonBriefSection,
  },
  {
    id: "customer",
    label: "Customer Scorecard",
    description: "Top account by sales this window, with score, rank, and movers.",
    href: CUSTOMER_HREF,
    enabledByDefault: true,
    getBriefSection: customerBriefSection,
  },
  {
    id: "vendor",
    label: "Vendor Scorecard",
    description: "Top vendor by sales this window, with score, rank, fill, and return health.",
    href: VENDOR_HREF,
    enabledByDefault: true,
    getBriefSection: vendorBriefSection,
  },
];

const BY_ID: Record<string, ScorecardBriefEntry> = {};
for (let i = 0; i < SCORECARD_BRIEF_REGISTRY.length; i++) {
  BY_ID[SCORECARD_BRIEF_REGISTRY[i].id] = SCORECARD_BRIEF_REGISTRY[i];
}

export function listScorecardBriefs(): ScorecardBriefEntry[] {
  return SCORECARD_BRIEF_REGISTRY.slice();
}

export function listScorecardBriefMeta(): ScorecardBriefMeta[] {
  const out: ScorecardBriefMeta[] = [];
  for (let i = 0; i < SCORECARD_BRIEF_REGISTRY.length; i++) {
    const row = SCORECARD_BRIEF_REGISTRY[i];
    out.push({
      id: row.id,
      label: row.label,
      description: row.description,
      enabledByDefault: row.enabledByDefault,
    });
  }
  return out;
}

export function getScorecardBrief(id: string): ScorecardBriefEntry | null {
  return BY_ID[id] || null;
}

export function defaultSelectedScorecardIds(): string[] {
  const out: string[] = [];
  for (let i = 0; i < SCORECARD_BRIEF_REGISTRY.length; i++) {
    if (SCORECARD_BRIEF_REGISTRY[i].enabledByDefault) {
      out.push(SCORECARD_BRIEF_REGISTRY[i].id);
    }
  }
  return out;
}

export function resolveSelectedScorecardIds(ids: string[]): ScorecardBriefEntry[] {
  const seen: Record<string, boolean> = {};
  const out: ScorecardBriefEntry[] = [];
  for (let i = 0; i < ids.length; i++) {
    const id = String(ids[i] || "").trim();
    if (!id || seen[id]) continue;
    seen[id] = true;
    const entry = getScorecardBrief(id);
    if (!entry) continue;
    out.push(entry);
  }
  return out;
}
