import { newId } from "./ids";
import { emptyLayout } from "./normalize";
import type { DashboardLayout, DashboardTemplateMeta, DashboardWidget } from "./types";

function widget(partial: Omit<DashboardWidget, "id">): DashboardWidget {
  return Object.assign({ id: newId() }, partial);
}

function layout(widgets: DashboardWidget[]): DashboardLayout {
  const doc = emptyLayout();
  doc.widgets = widgets;
  doc.askLinks = [];
  return doc;
}

export const DASHBOARD_TEMPLATES: {
  meta: DashboardTemplateMeta;
  build: () => DashboardLayout;
}[] = [
  {
    meta: {
      id: "executive-snapshot",
      name: "Executive snapshot",
      description: "Company health cards: sales, AR, working capital, exceptions, and an Ask Mike summary.",
      tools: ["get_executive_overview"],
    },
    build: function () {
      return layout([
        widget({
          type: "kpi",
          title: "Position",
          w: 12,
          tool: "get_executive_overview",
          bind: {
            kpis: [
              { label: "YTD sales", path: "ytd", format: "money", hintPath: "ytdVsLytdPct" },
              { label: "YTD GP", path: "ytdGp", format: "money" },
              { label: "AR", path: "ar", format: "money", hintPath: "arOverdue" },
              { label: "Working capital", path: "workingCapital", format: "money" },
              { label: "Fill rate", path: "fillRate", format: "pct" },
              { label: "Shorts", path: "shortValue", format: "money" },
            ],
          },
        }),
        widget({
          type: "table",
          title: "Needs attention",
          w: 6,
          tool: "get_executive_overview",
          bind: {
            table: {
              rowsPath: "exceptions",
              limit: 8,
              columns: [
                { key: "title", label: "Exception", format: "text" },
                { key: "detail", label: "Detail", format: "text" },
              ],
            },
          },
        }),
        widget({
          type: "ask",
          title: "Ask Mike about this dashboard",
          w: 6,
          askPrompt:
            'Summarize this executive snapshot using Morning Brief numbers only. Call out exceptions and one next step.',
          askMode: "normal",
        }),
      ]);
    },
  },
  {
    meta: {
      id: "sales-flash",
      name: "Sales flash",
      description: "Invoice book KPIs plus a note and an Ask Mike card for the current window.",
      tools: ["get_invoice_kpis"],
    },
    build: function () {
      return layout([
        widget({
          type: "kpi",
          title: "Invoice book",
          w: 12,
          tool: "get_invoice_kpis",
          bind: {
            kpis: [
              { label: "Merchandise $", path: "totalRevenue", format: "money" },
              { label: "Invoices", path: "invoiceCount", format: "int" },
              { label: "GP%", path: "grossProfitPct", format: "pct" },
              { label: "Active customers", path: "activeCustomers", format: "int" },
              { label: "This year", path: "currentRevenue", format: "money" },
              { label: "Last year", path: "previousRevenue", format: "money" },
            ],
          },
        }),
        widget({
          type: "text",
          title: "Note",
          w: 6,
          text: "YTD vs LY uses Invoice Dash KPIs. Apply a branch in the sidebar to scope the same APIs — there is no invented branch-rank metric.",
        }),
        widget({
          type: "ask",
          title: "Ask about the book",
          w: 6,
          askPrompt: "What stands out in the invoice book for this window? Quote only Invoice Dash KPIs.",
          askMode: "normal",
        }),
      ]);
    },
  },
  {
    meta: {
      id: "ar-collection",
      name: "AR collection",
      description: "Open AR/AP balances and the overdue customers driving the book.",
      tools: ["get_ar_ap_summary"],
    },
    build: function () {
      return layout([
        widget({
          type: "kpi",
          title: "Open books",
          w: 12,
          tool: "get_ar_ap_summary",
          bind: {
            kpis: [
              { label: "AR open", path: "ar.kpis.balance", format: "money" },
              { label: "AR overdue", path: "ar.kpis.overdueAmt", format: "money" },
              { label: "AR overdue %", path: "ar.kpis.overduePct", format: "pct" },
              { label: "AP open", path: "ap.kpis.balance", format: "money" },
            ],
          },
        }),
        widget({
          type: "table",
          title: "Top overdue customers",
          w: 6,
          tool: "get_ar_ap_summary",
          bind: {
            table: {
              rowsPath: "ar.overdue",
              limit: 12,
              columns: [
                { key: "name", label: "Customer", format: "text" },
                { key: "total", label: "Overdue $", format: "money" },
                { key: "count", label: "Invoices", format: "int" },
                { key: "pct", label: "Share", format: "pct" },
              ],
            },
          },
        }),
        widget({
          type: "chart",
          title: "Overdue concentration",
          w: 6,
          tool: "get_ar_ap_summary",
          bind: {
            chart: {
              rowsPath: "ar.overdue",
              xKey: "name",
              yKey: "total",
              chartType: "bar",
              limit: 8,
            },
          },
        }),
      ]);
    },
  },
  {
    meta: {
      id: "purchasing-open-book",
      name: "Purchasing open book",
      description: "Open POs, inbound risk, and what needs attention in purchasing.",
      tools: ["get_purchasing_overview"],
    },
    build: function () {
      return layout([
        widget({
          type: "kpi",
          title: "Open purchasing",
          w: 12,
          tool: "get_purchasing_overview",
          bind: {
            kpis: [
              { label: "Open POs", path: "kpis.openPoCount", format: "int" },
              { label: "Open PO $", path: "kpis.openPoValue", format: "money" },
              { label: "YTD ordered", path: "kpis.orderedValueYtd", format: "money" },
              { label: "YTD received", path: "kpis.receivedValueYtd", format: "money" },
              { label: "Overdue inbound", path: "kpis.overdueOpenPos", format: "int" },
            ],
          },
        }),
        widget({
          type: "table",
          title: "Needs attention",
          w: 12,
          tool: "get_purchasing_overview",
          bind: {
            table: {
              rowsPath: "needsAttention",
              limit: 8,
              columns: [
                { key: "title", label: "Item", format: "text" },
                { key: "detail", label: "Detail", format: "text" },
              ],
            },
          },
        }),
      ]);
    },
  },
];

export function listDashboardTemplates(): DashboardTemplateMeta[] {
  return DASHBOARD_TEMPLATES.map(function (entry) {
    return entry.meta;
  });
}

export function buildTemplateLayout(id: string): DashboardLayout | null {
  for (let i = 0; i < DASHBOARD_TEMPLATES.length; i++) {
    if (DASHBOARD_TEMPLATES[i].meta.id === id) {
      const doc = DASHBOARD_TEMPLATES[i].build();
      doc.templateId = DASHBOARD_TEMPLATES[i].meta.id;
      return doc;
    }
  }
  return null;
}

export function templateName(id: string) {
  for (let i = 0; i < DASHBOARD_TEMPLATES.length; i++) {
    if (DASHBOARD_TEMPLATES[i].meta.id === id) return DASHBOARD_TEMPLATES[i].meta.name;
  }
  return "Untitled dashboard";
}

export function blankWidget(type: DashboardWidget["type"]): DashboardWidget {
  if (type === "text") {
    return widget({ type: "text", title: "Note", w: 4, text: "Notes" });
  }
  if (type === "ask") {
    return widget({
      type: "ask",
      title: "Ask Mike",
      w: 4,
      askPrompt: "Summarize this dashboard using tenant dashboard numbers only.",
      askMode: "normal",
    });
  }
  if (type === "kpi") {
    return widget({
      type: "kpi",
      title: "KPIs",
      w: 12,
      tool: "get_executive_overview",
      bind: {
        kpis: [
          { label: "YTD sales", path: "ytd", format: "money" },
          { label: "YTD GP", path: "ytdGp", format: "money" },
        ],
      },
    });
  }
  if (type === "chart") {
    return widget({
      type: "chart",
      title: "Chart",
      w: 6,
      tool: "get_ar_ap_summary",
      bind: {
        chart: {
          rowsPath: "ar.overdue",
          xKey: "name",
          yKey: "total",
          chartType: "bar",
          limit: 8,
        },
      },
    });
  }
  return widget({
    type: "table",
    title: "Table",
    w: 6,
    tool: "get_executive_overview",
    bind: {
      table: {
        rowsPath: "exceptions",
        limit: 8,
        columns: [
          { key: "title", label: "Item", format: "text" },
          { key: "detail", label: "Detail", format: "text" },
        ],
      },
    },
  });
}
