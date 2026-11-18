import { newId } from "./ids";
import { emptyDoc } from "./normalize";
import type { ReportBlock, ReportDoc, ReportTemplateMeta } from "./types";

function block(partial: Omit<ReportBlock, "id">): ReportBlock {
  return Object.assign({ id: newId() }, partial);
}

function page(blocks: ReportBlock[]) {
  return { id: newId(), blocks: blocks };
}

function baseDoc(title: string, subtitle: string, blocks: ReportBlock[]): ReportDoc {
  const doc = emptyDoc();
  doc.header.title = title;
  doc.header.subtitle = subtitle;
  doc.pages = [page(blocks)];
  return doc;
}

export const REPORT_TEMPLATES: {
  meta: ReportTemplateMeta;
  build: () => ReportDoc;
}[] = [
  {
    meta: {
      id: "executive-one-pager",
      name: "Executive one-pager",
      description: "Company health one-pager: sales, AR, working capital, and what needs attention. Letter portrait is one page for the starter; extra rows paginate.",
      tools: ["get_executive_overview", "get_sales_scorecard"],
    },
    build: function () {
      return baseDoc("Executive one-pager", "Morning Brief · company health", [
        block({
          type: "kpi",
          title: "Position",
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
        block({
          type: "scorecard",
          title: "Sales grade",
          tool: "get_sales_scorecard",
          bind: {
            scorecard: {
              gradePath: "grade",
              scorePath: "score",
              labelPath: "vsLabel",
              metricsPath: "metrics",
            },
          },
        }),
        block({
          type: "narrative",
          title: "Mike Says",
          tool: "get_executive_overview",
          bind: { narrativePath: "mikeSays" },
        }),
        block({
          type: "table",
          title: "Needs attention",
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
      ]);
    },
  },
  {
    meta: {
      id: "sales-flash",
      name: "Sales flash",
      description: "Invoice book and sales grade for the current year / month / branch window.",
      tools: ["get_invoice_kpis", "get_sales_scorecard"],
    },
    build: function () {
      return baseDoc("Sales flash", "Invoice book · YTD vs last year", [
        block({
          type: "kpi",
          title: "Invoice book",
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
        block({
          type: "scorecard",
          title: "Sales scorecard",
          tool: "get_sales_scorecard",
          bind: {
            scorecard: {
              gradePath: "grade",
              scorePath: "score",
              labelPath: "vsLabel",
              metricsPath: "metrics",
            },
          },
        }),
        block({
          type: "text",
          bind: {
            text: "YTD vs LY uses Invoice Dash KPIs and the Sales Scorecard. Apply a branch in the sidebar to scope the same APIs — there is no separate invented branch-rank metric.",
          },
        }),
      ]);
    },
  },
  {
    meta: {
      id: "ar-collection",
      name: "AR collection",
      description: "Open receivables, overdue %, and the customers driving the overdue book.",
      tools: ["get_ar_ap_summary"],
    },
    build: function () {
      return baseDoc("AR collection", "Open receivables · overdue book", [
        block({
          type: "kpi",
          title: "Open books",
          tool: "get_ar_ap_summary",
          bind: {
            kpis: [
              { label: "AR open", path: "ar.kpis.balance", format: "money" },
              { label: "AR overdue", path: "ar.kpis.overdueAmt", format: "money" },
              { label: "AR overdue %", path: "ar.kpis.overduePct", format: "pct" },
              { label: "AP open", path: "ap.kpis.balance", format: "money" },
              { label: "AP overdue", path: "ap.kpis.overdueAmt", format: "money" },
            ],
          },
        }),
        block({
          type: "table",
          title: "Top overdue customers",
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
        block({
          type: "chart",
          title: "Overdue concentration",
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
      description: "Open POs, inbound risk, top vendors, and what needs attention.",
      tools: ["get_purchasing_overview"],
    },
    build: function () {
      return baseDoc("Purchasing open book", "Open POs · inbound risk", [
        block({
          type: "kpi",
          title: "Open purchasing",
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
        block({
          type: "table",
          title: "Top vendors",
          tool: "get_purchasing_overview",
          bind: {
            table: {
              rowsPath: "topVendors",
              limit: 8,
              columns: [
                { key: "label", label: "Vendor", format: "text" },
                { key: "value", label: "Open $", format: "money" },
                { key: "count", label: "POs", format: "int" },
              ],
            },
          },
        }),
        block({
          type: "table",
          title: "Needs attention",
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

export function listReportTemplates(): ReportTemplateMeta[] {
  return REPORT_TEMPLATES.map(function (entry) {
    return entry.meta;
  });
}

export function buildTemplateDoc(id: string): ReportDoc | null {
  for (let i = 0; i < REPORT_TEMPLATES.length; i++) {
    if (REPORT_TEMPLATES[i].meta.id === id) {
      const doc = REPORT_TEMPLATES[i].build();
      doc.templateId = REPORT_TEMPLATES[i].meta.id;
      return doc;
    }
  }
  return null;
}

export function templateName(id: string) {
  for (let i = 0; i < REPORT_TEMPLATES.length; i++) {
    if (REPORT_TEMPLATES[i].meta.id === id) return REPORT_TEMPLATES[i].meta.name;
  }
  return "Untitled report";
}
