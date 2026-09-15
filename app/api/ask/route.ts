import { NextResponse } from "next/server";
import { getSql } from "../../lib/db";
import { assertSafeSelect, applyNteTenantWrappers } from "../../lib/askSql";
import { requireApiTenant } from "../../lib/auth/sessionTenant";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type ChatMsg = { role: "user" | "assistant"; content: string };

const TOOLS = [
  {
    type: "function",
    function: {
      name: "run_sql",
      description:
        "Run a read-only SELECT on invoice, open-order, quote, AR, AP, GL, inventory, or operations tables. Always include LIMIT. Invoice merchandise is mdse_amt. Open orders: nte_so_h/d (join h.order_num = d.\"ORDER#\"). Quotes: nte_quotes_h/d and nte_quotes_converted (quote_num). AR open: nte_accounting_open_ar (balance, due_date, terms). AR paid: nte_accounting_invoice_paid (amount, paid_date, disc_taken) and nte_accounting_payments_ar (adj_amt, adj_gl). AP open: nte_accounting_open_ap (vendor name, balance, disc_amt). AP payments: nte_accounting_payments_ap (payment_amount, check_date, vname). GL: nte_glb period ending balances per01_end_bal..per12_end_bal joined to nte_gl_group on group_code. Inventory: nte_inventory_value (prod_num, c2_cost_wh01, quoted 01_oh..08_oh and 01_stock_value..08_stock_value) and nte_inventory_status (prod_num, whse_num, oh, comm_av, on_po, onst_in_av, onst_out_av, avail, whse_rank, overall_rank). Operations: fill = \"QTY.SHP\"/\"ORIG.ORD.QTY\" (clamp 0-1), BO rate = \"QTY.BO\"/\"ORIG.ORD.QTY\", writer_name on invoice_h, OPEN.AMT from nte_so_h. Quote reserved columns b.\"group\" and b.\"desc\". Match invoice salesman with LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER('House').",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "show_chart",
      description:
        "Render a chart from the latest SQL rows. Call after run_sql. xKey and yKey must match column names in those rows.",
      parameters: {
        type: "object",
        properties: {
          type: { type: "string", enum: ["bar", "line", "pie"] },
          title: { type: "string" },
          xKey: { type: "string" },
          yKey: { type: "string" },
        },
        required: ["type", "title", "xKey", "yKey"],
      },
    },
  },
];

async function loadDimensionLabels(companyTag: string | null) {
  try {
    const sql = getSql();
    const [salesmen, branches] = await Promise.all([
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as label
        FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      ORDER BY label
        LIMIT 200
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') as label
        FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      ORDER BY label
        LIMIT 50
      `,
    ]);
    return {
      salesmen: salesmen.map((r: any) => String(r.label || "")).filter(Boolean),
      branches: branches.map((r: any) => String(r.label || "")).filter(Boolean),
    };
  } catch {
    return { salesmen: [] as string[], branches: [] as string[] };
  }
}

function systemPrompt(
  year: string,
  month: string,
  salesman: string,
  branch: string,
  salesmen: string[],
  branches: string[]
) {
  const salesmanList = salesmen.length ? salesmen.join(", ") : "(query distinct labels if needed)";
  const branchList = branches.length ? branches.join(", ") : "(query distinct labels if needed)";
  return `You are Mike, the MCubed BI analyst. Answer from the tables you query.

Invoice Dash tables:
- public.nte_invoice_h (one row per invoice). Snake_case columns: invoice_num, inv_date, cust_num, cust_nm, slsman, slmn_name_full, writer_name, ord_entby, shpvia, svia_desc, shipto_state, shipto_city, mdse_amt (MDSE.AMT merchandise $), inv_amount, inv_net_gp_dollar, gp_dollar, due_date, branch, whse, manifest_date, post_date, fiscal, order_type, loaded_at.
- public.nte_invoice_d (line items). Quoted ERP names: "INVOICE#", "PROD", "PROD.DESC", "LINE.EXT" (line sales $), "ORIG.ORD.QTY", "QTY.SHP", "QTY.BO", "MAIN.VNAME", "PRIMARY.VENDOR", "LINE.ITEM.WHSE", "LINE.GP$".
Join: h.invoice_num = d."INVOICE#".
Writer on the header is COALESCE(writer_name, ord_entby). Warehouse on the line is "LINE.ITEM.WHSE" (fallback h.whse).

Open Order Dash tables:
- public.nte_so_h / public.nte_so_d: open sales orders. Header key order_num joins d."ORDER#". Open merchandise is remaining line dollars: "QTY.OPEN" * COALESCE("NET.PRICE", "PRICE"). Open order $ is header open_amt (merch + tax + freight + misc remaining). Other amounts: gp_dollar. Order date is h."date"; aging is days since that date. Detail "QTY.BO" > 0 means Back Order, else Shippable.
- public.nte_quotes_h / public.nte_quotes_d: quotes. Header key order_num. Amounts: mdse_tot, gp. Dates: quote_date, exp_date.
- public.nte_quotes_converted: quote_num is the quote, order_num is the converted sales order. A quote is fulfilled when quote_num matches nte_quotes_h.order_num.

AR/AP Dash tables:
- public.nte_accounting_open_ar: open AR invoices. Amounts: balance, total_amount, disc_amt. Dates: invoice_date, due_date, disc_due_date (text). Overdue when due_date < today. Join nte_invoice_h on invoice_num for cust_nm and salesman. Salesman on the AR row is slsmn.
- public.nte_accounting_invoice_paid: paid AR invoices. amount, ap_cash, disc_taken, adj_taken, paid_date, invoice_date. Join nte_invoice_h for due_date, cust_nm, branch, salesman. Paid on time when paid_date <= due_date. DPO is AVG(paid_date - invoice_date).
- public.nte_accounting_payments_ar: AR cash applications. adj_amt / adj_gl / category / misc_desc for adjustment GL. Payment date is "date".
- public.nte_accounting_open_ap: open AP invoices. Vendor is name / vendor_num. Amounts: balance, total_amount, disc_amt. Dates: invoice_date, due_date (text). Overdue when due_date < today. Branch is on the AP row. Do not join invoice_h or apply salesman.
- public.nte_accounting_payments_ap: AP check payments. Paid $ is payment_amount (fallback net_amt). Discount is disc_amt. Dates: check_date, invoice_date, due_date. Vendor is vname / vendor_num. Status may be Late/On Time; otherwise Late when check_date > due_date. DSO is AVG(check_date - invoice_date). Optional join to nte_accounting_invoice_paid on invoice_num for disc_taken / ap_cash. No salesman.

GL Dash tables:
- public.nte_glb: GL balances by account and fiscal year. Quote reserved columns "group" and "desc". Amounts are text period ending balances per01_end_bal .. per12_end_bal plus ending_balance. fiscal_year and fiscal01 (period 1 end date) are text. Income statement balances are treated as YTD (monthly activity = this period minus prior). Balance sheet uses the ending balance as a rolling position. Do not apply salesman.
- public.nte_gl_group: group_code joins nte_glb."group". reports is Income Statement or Balance Sheet. "desc" is the group description.
Typical groups: PSI (product sales), COS, DISC, B CASH, B AR, B INV, B AP. Current assets ≈ cash+AR+inventory+OCA+MKT. Current liabilities ≈ AP+CCP+customer deposits+payroll/rent/accrued. Cash flow is indirect: net income plus working-capital, PPE, and debt/equity changes, reconciling beginning cash to ending cash. No salesman.

Inventory Dash tables (as-of snapshots; ignore year/month/salesman unless the user asks about invoices). Pages: Overview, Value, Inventory Shorts (users may still say Lacking). Shorts = SKUs short vs 4-week peak-demand cover (need = peak weekly × 4; short = need − OH − on PO − inbound):
- public.nte_inventory_value: one row per product. Join key prod_num. C2 unit cost is c2_cost_wh01. Warehouse on-hand and stock value are wide columns that MUST be quoted because they start with digits: "01_oh" / "01_stock_value" through "08_oh" / "08_stock_value". Unpivot to compare warehouses. Amounts are text.
- public.nte_inventory_status: product × warehouse. Join value on TRIM(prod_num); normalize warehouse with LTRIM(whse_num, '0') vs value 01..08. Columns: oh, comm_av (committed), on_po, onst_in_av (inbound transfer), onst_out_av (outbound), avail, whse_rank, overall_rank. No product line, vendor, or weekly demand on these extracts — those come from nte_invoice_d ("PROD", "PROD.LINE", "PRIMARY.VENDOR" / "MAIN.VNAME", "QTY.SHP") joined to nte_invoice_h.inv_date.
Quote reserved warehouse columns on value. No salesman.

Operations Dash (invoices + live open orders + inventory status):
- Fill rate = SUM("QTY.SHP") / SUM("ORIG.ORD.QTY"), clamped 0–100%. Backorder rate = SUM("QTY.BO") / SUM("ORIG.ORD.QTY"), clamped 0–100%. Never report a negative fill rate.
- Avg order age and OPEN.AMT come from nte_so_h (h."date", h.open_amt, h.writer). Invoices have no remaining open amount and no original order date.
- Cycle time proxy = inv_date − COALESCE(manifest_date, post_date). Typical average excludes ages over 30 days.
- Warehouse readiness joins recent invoice demand to nte_inventory_status (oh, comm_av, on_po, avail).

Amount columns are often text. Cast with:
NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric

Sidebar filters now: year=${year || "all"} (all = current year plus previous 2 years for invoices; open orders/quotes with year=all means the full extract), month=${month || "all"}, salesman=${salesman || "all"}, branch=${branch || "all"}.
Apply them unless the user overrode them. Dates: h.inv_date::date BETWEEN 'YYYY-01-01' AND 'YYYY-12-31' (when year is all, use the current calendar year and the previous 2 years). Branch: COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown').

Salesman matching is critical. The sidebar label is NOT always slmn_name_full. It is:
COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')
On orders/quotes there is only slsman. Names are stored in mixed/upper case. "House" is the real salesman HOUSE (often in slsman with a blank slmn_name_full). Never filter slmn_name_full or slsman alone on invoices. Always:
LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER('House')
Map the user's wording to a known label (case-insensitive). Known salesmen: ${salesmanList}.
Known branches: ${branchList}.
If a salesman/year filter returns 0 rows, first list matching salesman labels with ILIKE before saying there are no sales.

YoY comparisons must use the current year plus the previous 2 years.

For rankings, totals, trends, or breakdowns, call run_sql then show_chart (bar, line, or pie). Keep answers short. If SQL fails, fix and retry.`;
}

async function runSql(query: string, companyTag: string | null) {
  const safe = applyNteTenantWrappers(assertSafeSelect(query), companyTag || "");
  const sql = getSql() as any;
  const rows = typeof sql.query === "function" ? await sql.query(safe) : await sql(safe, []);
  return { query: safe, rows: Array.isArray(rows) ? rows : rows?.rows || [] };
}

function parseArgs(raw: string) {
  try {
    return JSON.parse(raw || "{}");
  } catch {
    return {};
  }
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
  const model =
    process.env.OPENAI_MODEL || (useGateway ? "openai/gpt-4o-mini" : "gpt-4o-mini");
  return { key, url: `${base}/chat/completions`, model, useGateway };
}

export async function GET(request: Request) {
  const oidc = request.headers.get("x-vercel-oidc-token") || process.env.VERCEL_OIDC_TOKEN;
  return NextResponse.json({
    openaiApiKey: Boolean(process.env.OPENAI_API_KEY || process.env.OPENAI_KEY),
    aiGatewayKey: Boolean(process.env.AI_GATEWAY_API_KEY),
    oidc: Boolean(oidc),
    vercelEnv: process.env.VERCEL_ENV || null,
  });
}

export async function POST(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const { key: apiKey, url, model } = openaiConfig(request);
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "Ask Mike has no OpenAI credentials. In Vercel: set OPENAI_API_KEY for Production, or enable AI Gateway (OIDC), then Redeploy.",
        },
        { status: 503 }
      );
    }

    const body = await request.json();
    const question = String(body.question || "").trim();
    if (!question) {
      return NextResponse.json({ error: "Ask a question first." }, { status: 400 });
    }
    const year = String(body.year || "all");
    const month = String(body.month || "all");
    const salesman = String(body.salesman || "all");
    const branch = String(body.branch || "all");
    const history: ChatMsg[] = Array.isArray(body.history) ? body.history.slice(-8) : [];
    const labels = await loadDimensionLabels(companyTag);

    const messages: any[] = [
      { role: "system", content: systemPrompt(year, month, salesman, branch, labels.salesmen, labels.branches) },
      ...history.map((m) => ({ role: m.role, content: m.content })),
      { role: "user", content: question },
    ];

    let lastRows: any[] = [];
    let chart: any = null;
    let answer = "";

    for (let i = 0; i < 6; i++) {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          messages,
          tools: TOOLS,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        return NextResponse.json(
          { error: data.error?.message || "OpenAI request failed" },
          { status: 500 }
        );
      }

      const msg = data.choices?.[0]?.message;
      if (!msg) {
        return NextResponse.json({ error: "No response from Mike" }, { status: 500 });
      }

      if (msg.tool_calls?.length) {
        messages.push({ role: "assistant", content: msg.content || "", tool_calls: msg.tool_calls });
        for (const call of msg.tool_calls) {
          const args = parseArgs(call.function?.arguments);
          if (call.function?.name === "run_sql") {
            try {
              const result = await runSql(String(args.query || ""), companyTag);
              lastRows = result.rows;
              messages.push({
                role: "tool",
                tool_call_id: call.id,
                content: JSON.stringify({ query: result.query, rowCount: lastRows.length, rows: lastRows }),
              });
            } catch (e: any) {
              messages.push({
                role: "tool",
                tool_call_id: call.id,
                content: JSON.stringify({ error: e.message }),
              });
            }
          } else if (call.function?.name === "show_chart") {
            chart = {
              type: args.type === "line" || args.type === "pie" ? args.type : "bar",
              title: String(args.title || "Chart"),
              xKey: String(args.xKey || ""),
              yKey: String(args.yKey || ""),
              data: lastRows,
            };
            messages.push({
              role: "tool",
              tool_call_id: call.id,
              content: JSON.stringify({ ok: true, points: lastRows.length }),
            });
          } else {
            messages.push({
              role: "tool",
              tool_call_id: call.id,
              content: JSON.stringify({ error: "Unknown tool" }),
            });
          }
        }
        continue;
      }

      answer = String(msg.content || "").trim();
      break;
    }

    if (!answer && chart) {
      answer = "Here is the chart from the invoice data.";
    }
    if (!answer) {
      answer = "I could not complete that question. Try asking for a specific total, ranking, or trend.";
    }

    return NextResponse.json({ answer, chart });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
