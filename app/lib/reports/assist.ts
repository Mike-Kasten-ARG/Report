import { suggestAskTools } from "../askEval";
import type { AskContext } from "../askTools";
import { askToolNames, runAskTool } from "../askTools";
import { newId } from "./ids";
import { normalizeBlock } from "./normalize";
import type { ReportBlock } from "./types";

export type AssistProposal = {
  rationale: string;
  blocks: ReportBlock[];
  tools: string[];
  grounded: boolean;
};

type Recipe = {
  test: RegExp;
  tool: string;
  blocks: () => Omit<ReportBlock, "id">[];
};

const RECIPES: Recipe[] = [
  {
    test: /morning brief|exception|company health|mike says/,
    tool: "get_executive_overview",
    blocks: function () {
      return [
        {
          type: "kpi",
          title: "Morning Brief position",
          tool: "get_executive_overview",
          bind: {
            kpis: [
              { label: "YTD sales", path: "ytd", format: "money", hintPath: "ytdVsLytdPct" },
              { label: "AR overdue", path: "arOverdue", format: "money" },
              { label: "Fill rate", path: "fillRate", format: "pct" },
              { label: "Shorts", path: "shortValue", format: "money" },
            ],
          },
        },
        {
          type: "narrative",
          title: "Mike Says",
          tool: "get_executive_overview",
          bind: { narrativePath: "mikeSays" },
        },
        {
          type: "table",
          title: "Exceptions",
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
        },
      ];
    },
  },
  {
    test: /ytd sales|vs ly|last year|sales flash|invoice kpi|gp%/,
    tool: "get_invoice_kpis",
    blocks: function () {
      return [
        {
          type: "kpi",
          title: "YTD sales vs LY",
          tool: "get_invoice_kpis",
          bind: {
            kpis: [
              { label: "This year", path: "currentRevenue", format: "money" },
              { label: "Last year", path: "previousRevenue", format: "money" },
              { label: "Merchandise $", path: "totalRevenue", format: "money" },
              { label: "GP%", path: "grossProfitPct", format: "pct" },
            ],
          },
        },
        {
          type: "text",
          bind: {
            text: "Branch scoping uses the sidebar branch filter on Invoice Dash KPIs. There is no dashboard API that ranks every branch's YTD vs LY as a table.",
          },
        },
      ];
    },
  },
  {
    test: /salesperson scorecard|salesman scorecard|rep scorecard/,
    tool: "get_salesperson_scorecard",
    blocks: function () {
      return [
        {
          type: "scorecard",
          title: "Salesperson scorecard",
          tool: "get_salesperson_scorecard",
          bind: {
            scorecard: {
              gradePath: "selected.rank",
              scorePath: "selected.score",
              labelPath: "selected.name",
              metricsPath: "selected.metrics",
            },
          },
        },
      ];
    },
  },
  {
    test: /scorecard|grade/,
    tool: "get_sales_scorecard",
    blocks: function () {
      return [
        {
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
        },
      ];
    },
  },
  {
    test: /ar aging|overdue|collection|receivable/,
    tool: "get_ar_ap_summary",
    blocks: function () {
      return [
        {
          type: "kpi",
          title: "AR / AP",
          tool: "get_ar_ap_summary",
          bind: {
            kpis: [
              { label: "AR open", path: "ar.kpis.balance", format: "money" },
              { label: "AR overdue", path: "ar.kpis.overdueAmt", format: "money" },
              { label: "AR overdue %", path: "ar.kpis.overduePct", format: "pct" },
            ],
          },
        },
        {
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
              ],
            },
          },
        },
      ];
    },
  },
  {
    test: /open po|purchasing|inbound|late inbound/,
    tool: "get_purchasing_overview",
    blocks: function () {
      return [
        {
          type: "kpi",
          title: "Purchasing",
          tool: "get_purchasing_overview",
          bind: {
            kpis: [
              { label: "Open PO $", path: "kpis.openPoValue", format: "money" },
              { label: "Open POs", path: "kpis.openPoCount", format: "int" },
              { label: "Overdue inbound", path: "kpis.overdueOpenPos", format: "int" },
            ],
          },
        },
        {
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
              ],
            },
          },
        },
      ];
    },
  },
];

function blocksFromRecipe(recipe: Recipe): ReportBlock[] {
  const raw = recipe.blocks();
  const out: ReportBlock[] = [];
  for (let i = 0; i < raw.length; i++) {
    const block = normalizeBlock(Object.assign({ id: newId() }, raw[i]));
    if (block) out.push(block);
  }
  return out;
}

function recipesFor(question: string): Recipe[] {
  const q = String(question || "").toLowerCase();
  const hits: Recipe[] = [];
  for (let i = 0; i < RECIPES.length; i++) {
    if (RECIPES[i].test.test(q)) hits.push(RECIPES[i]);
  }
  return hits;
}

function openaiConfig(request: Request) {
  const oidc = request.headers.get("x-vercel-oidc-token") || process.env.VERCEL_OIDC_TOKEN || "";
  const directKey = process.env.OPENAI_API_KEY || process.env.OPENAI_KEY || "";
  const gatewayKey = process.env.AI_GATEWAY_API_KEY || "";
  const key = directKey || gatewayKey || oidc;
  const useGateway = !directKey;
  const base = (
    process.env.OPENAI_BASE_URL ||
    (useGateway ? "https://ai-gateway.vercel.sh/v1" : "https://api.openai.com/v1")
  ).replace(/\/$/, "");
  const model = process.env.OPENAI_MODEL || (useGateway ? "openai/gpt-4o-mini" : "gpt-4o-mini");
  return { key: key, url: base + "/chat/completions", model: model };
}

function parseJsonObject(text: string): any | null {
  const raw = String(text || "").trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(raw.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function blocksFromModel(raw: unknown): ReportBlock[] {
  if (!raw || typeof raw !== "object") return [];
  const list = Array.isArray((raw as any).blocks) ? (raw as any).blocks : [];
  const out: ReportBlock[] = [];
  const allowed = askToolNames();
  for (let i = 0; i < list.length; i++) {
    const block = normalizeBlock(Object.assign({ id: newId() }, list[i] || {}));
    if (!block) continue;
    if (block.tool && allowed.indexOf(block.tool) < 0) continue;
    out.push(block);
  }
  return out.slice(0, 6);
}

export async function proposeReportBlocks(opts: {
  request: Request;
  ctx: AskContext;
  question: string;
}): Promise<AssistProposal> {
  const question = String(opts.question || "").trim();
  const recipes = recipesFor(question);
  const toolHints = suggestAskTools(question);
  const tools: string[] = [];
  function addTool(name: string) {
    if (!name || tools.indexOf(name) >= 0) return;
    tools.push(name);
  }
  for (let i = 0; i < recipes.length; i++) addTool(recipes[i].tool);
  for (let i = 0; i < toolHints.length; i++) addTool(toolHints[i]);

  const toolNotes: string[] = [];
  for (let i = 0; i < Math.min(3, tools.length); i++) {
    const result = await runAskTool(tools[i], opts.ctx, {});
    if (result.ok) {
      toolNotes.push(tools[i] + ": ok");
    } else {
      toolNotes.push(tools[i] + ": " + (result.error || "failed"));
    }
  }

  const fallbackBlocks: ReportBlock[] = [];
  if (recipes.length) {
    for (let i = 0; i < recipes.length; i++) {
      const next = blocksFromRecipe(recipes[i]);
      for (let b = 0; b < next.length; b++) fallbackBlocks.push(next[b]);
    }
  } else if (tools[0] === "get_executive_overview") {
    fallbackBlocks.push.apply(fallbackBlocks, blocksFromRecipe(RECIPES[0]));
  }

  const cfg = openaiConfig(opts.request);
  let rationale =
    "Grounded in " +
    (tools.join(", ") || "Morning Brief") +
    ". Accept to drop these blocks on the current page.";
  let blocks = fallbackBlocks.slice(0, 6);

  if (cfg.key && question) {
    try {
      const res = await fetch(cfg.url, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + cfg.key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: cfg.model,
          temperature: 0.1,
          messages: [
            {
              role: "system",
              content:
                "You are Mike, proposing print-report layout blocks for Ask Mike BI. " +
                "Only use these tools: " +
                askToolNames().join(", ") +
                ". Never invent metrics. Return JSON only: " +
                '{"rationale":"short","blocks":[{"type":"kpi|chart|table|narrative|scorecard|text","title":"","tool":"get_...","bind":{}}]} ' +
                "bind.kpis is [{label,path,format}], bind.table is {rowsPath,columns:[{key,label,format}]}, " +
                "bind.chart is {rowsPath,xKey,yKey,chartType}, bind.narrativePath / bind.scorecard / bind.text as needed. " +
                "If the user asks for a metric no tool returns (e.g. YTD vs LY by every branch), say so in rationale and propose the closest grounded blocks.",
            },
            {
              role: "user",
              content:
                "Prompt: " +
                question +
                "\nTools already run: " +
                toolNotes.join("; ") +
                "\nSuggested tools: " +
                tools.join(", "),
            },
          ],
        }),
      });
      const data = await res.json();
      const content = String(
        (data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || ""
      );
      const parsed = parseJsonObject(content);
      const modelBlocks = blocksFromModel(parsed);
      if (modelBlocks.length) {
        blocks = modelBlocks;
        if (parsed && parsed.rationale) rationale = String(parsed.rationale);
      } else if (parsed && parsed.rationale) {
        rationale = String(parsed.rationale);
      }
    } catch {
      // keep deterministic recipes
    }
  }

  if (!blocks.length) {
    blocks = blocksFromRecipe(RECIPES[0]);
    rationale =
      "I do not have a closer dashboard API for that ask. Here is a Morning Brief block set you can edit.";
  }

  return {
    rationale: rationale,
    blocks: blocks,
    tools: tools,
    grounded: true,
  };
}
