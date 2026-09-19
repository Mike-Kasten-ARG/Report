import { normalizeBlock } from "../reports/normalize";
import { newId } from "./ids";
import {
  DASHBOARD_ASK_LINK_MAX,
  DASHBOARD_NAME_MAX,
  DASHBOARD_WIDGET_MAX,
  DASHBOARD_WIDTHS,
  type DashboardAskLink,
  type DashboardAskMode,
  type DashboardLayout,
  type DashboardScope,
  type DashboardWidget,
  type DashboardWidgetType,
  type DashboardWidth,
} from "./types";

const WIDGET_TYPES: Record<string, boolean> = {
  kpi: true,
  chart: true,
  table: true,
  text: true,
  ask: true,
};

const WIDTH_SET: Record<number, boolean> = {};
for (let i = 0; i < DASHBOARD_WIDTHS.length; i++) WIDTH_SET[DASHBOARD_WIDTHS[i]] = true;

function asText(value: unknown, fallback = "") {
  const text = String(value == null ? "" : value).trim();
  return text || fallback;
}

export function normalizeScope(value: unknown): DashboardScope {
  return String(value == null ? "" : value)
    .trim()
    .toLowerCase() === "tenant"
    ? "tenant"
    : "user";
}

export function normalizeAskMode(value: unknown): DashboardAskMode {
  const raw = String(value == null ? "" : value)
    .trim()
    .toLowerCase();
  return raw === "predict" ? "Predict" : "normal";
}

export function normalizeWidth(value: unknown, fallback: DashboardWidth = 6): DashboardWidth {
  const n = Number(value);
  if (WIDTH_SET[n]) return n as DashboardWidth;
  if (n >= 10) return 12;
  if (n >= 5) return 6;
  if (n >= 3.5) return 4;
  if (n >= 1) return 3;
  return fallback;
}

export function normalizeName(value: unknown, fallback = "Untitled dashboard"): string {
  const name = asText(value).replace(/\s+/g, " ").slice(0, DASHBOARD_NAME_MAX);
  return name || fallback;
}

export function normalizeAskLink(raw: unknown): DashboardAskLink | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const prompt = asText(obj.prompt).slice(0, 4000);
  if (!prompt) return null;
  const name = asText(obj.name, prompt.slice(0, 40)).slice(0, 80) || "Untitled prompt";
  const link: DashboardAskLink = {
    id: asText(obj.id) || newId(),
    name: name,
    prompt: prompt,
    mode: normalizeAskMode(obj.mode),
  };
  const savedId = asText(obj.savedPromptId);
  if (savedId) link.savedPromptId = savedId.slice(0, 80);
  return link;
}

export function normalizeWidget(raw: unknown): DashboardWidget | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const type = asText(obj.type) as DashboardWidgetType;
  if (!WIDGET_TYPES[type]) return null;
  const widget: DashboardWidget = {
    id: asText(obj.id) || newId(),
    type: type,
    w: normalizeWidth(obj.w, type === "kpi" ? 12 : type === "text" || type === "ask" ? 4 : 6),
  };
  if (asText(obj.title)) widget.title = asText(obj.title).slice(0, 80);
  if (type === "text") {
    widget.text = asText(obj.text || (obj.bind && typeof obj.bind === "object" ? (obj.bind as { text?: unknown }).text : "")).slice(
      0,
      4000
    );
    return widget;
  }
  if (type === "ask") {
    widget.askPrompt = asText(obj.askPrompt).slice(0, 4000);
    widget.askMode = normalizeAskMode(obj.askMode);
    const savedId = asText(obj.savedPromptId);
    if (savedId) widget.savedPromptId = savedId.slice(0, 80);
    if (!widget.askPrompt && !widget.savedPromptId) widget.askPrompt = "Summarize this dashboard using tenant dashboard numbers only.";
    return widget;
  }
  const asBlock = normalizeBlock({
    id: widget.id,
    type: type,
    title: widget.title,
    tool: obj.tool,
    args: obj.args,
    bind: obj.bind,
  });
  if (!asBlock) return null;
  widget.tool = asBlock.tool;
  widget.args = asBlock.args;
  widget.bind = asBlock.bind;
  widget.title = asBlock.title || widget.title;
  return widget;
}

export function emptyLayout(): DashboardLayout {
  return { widgets: [], askLinks: [] };
}

const LIVE_WIDGET: Record<string, boolean> = {
  kpi: true,
  chart: true,
  table: true,
};

export function listWidgetTypes(layout: DashboardLayout): string[] {
  const seen: string[] = [];
  for (let i = 0; i < layout.widgets.length; i++) {
    const type = layout.widgets[i].type;
    if (seen.indexOf(type) < 0) seen.push(type);
  }
  return seen;
}

export function isDraftLayout(layout: DashboardLayout): boolean {
  for (let i = 0; i < layout.widgets.length; i++) {
    const widget = layout.widgets[i];
    if (LIVE_WIDGET[widget.type]) return false;
    if (widget.type === "text" && asText(widget.text)) return false;
    if (widget.type === "ask") return false;
  }
  return true;
}

export function normalizeLayout(raw: unknown): DashboardLayout {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const widgetsIn = Array.isArray(obj.widgets) ? obj.widgets : [];
  const widgets: DashboardWidget[] = [];
  for (let i = 0; i < widgetsIn.length && widgets.length < DASHBOARD_WIDGET_MAX; i++) {
    const widget = normalizeWidget(widgetsIn[i]);
    if (widget) widgets.push(widget);
  }
  const linksIn = Array.isArray(obj.askLinks) ? obj.askLinks : [];
  const askLinks: DashboardAskLink[] = [];
  for (let i = 0; i < linksIn.length && askLinks.length < DASHBOARD_ASK_LINK_MAX; i++) {
    const link = normalizeAskLink(linksIn[i]);
    if (link) askLinks.push(link);
  }
  const templateId = asText(obj.templateId).slice(0, 60);
  const layout: DashboardLayout = { widgets: widgets, askLinks: askLinks };
  if (obj.archived === true) layout.archived = true;
  if (templateId) layout.templateId = templateId;
  return layout;
}

export function widgetTitles(layout: DashboardLayout): string[] {
  const out: string[] = [];
  for (let i = 0; i < layout.widgets.length; i++) {
    const w = layout.widgets[i];
    out.push(w.title || w.type);
  }
  return out;
}

export function buildDashboardAskPrompt(opts: {
  name: string;
  layout: DashboardLayout;
  widget?: DashboardWidget | null;
}): string {
  const titles = widgetTitles(opts.layout);
  const list = titles.length ? titles.join("; ") : "no widgets yet";
  if (opts.widget) {
    const title = opts.widget.title || opts.widget.type;
    const extra =
      opts.widget.type === "ask"
        ? opts.widget.askPrompt || ""
        : opts.widget.type === "text"
          ? String(opts.widget.text || "").slice(0, 240)
          : opts.widget.tool
            ? "grounded in " + opts.widget.tool
            : "";
    return (
      'Ask about the "' +
      title +
      '" widget on saved dashboard "' +
      opts.name +
      '". Dashboard widgets: ' +
      list +
      ". " +
      (extra ? extra + ". " : "") +
      "Use only tenant dashboard numbers. What stands out, and what should I do next?"
    );
  }
  return (
    'Summarize the saved dashboard "' +
    opts.name +
    '" using only tenant dashboard numbers. Widgets: ' +
    list +
    ". Call out what needs attention and one next step."
  );
}
