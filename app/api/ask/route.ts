import { NextResponse } from "next/server";
import { requireApiTenantTab } from "../../lib/auth/sessionTenant";
import {
  type AskContext,
  type AskSource,
  mergeAskSources,
  openaiAskTools,
  runAskTool,
} from "../../lib/askTools";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type ChatMsg = { role: "user" | "assistant"; content: string };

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
  return { key: key, url: base + "/chat/completions", model: model };
}

function systemPrompt(year: string, month: string, salesman: string, branch: string) {
  return `You are Mike, the MCubed BI analyst for the signed-in tenant.

Rules:
- Every number must come from a tool result. Never invent, estimate, round-up from memory, or reuse figures from chat history unless a tool just returned them.
- Cite the metric name and the window from the tool JSON (MTD, YTD, LYTD, LMTD, or as-of date).
- Include 1-3 dashboard links from tool "sources" when they help the user drill in.
- If a tool returns error or empty data, say you do not have that data and name the right dash. Do not fill gaps with guesses.
- If no tool covers the question (payroll, HR, forecasts, return reasons, columns the dashboards do not have), say so plainly and suggest the closest dash.
- Cross-domain questions should call more than one tool.
- Keep answers short.

Sidebar filters already applied unless you override them with tool arguments: year=${year || "all"}, month=${month || "all"}, salesman=${salesman || "all"}, branch=${branch || "all"}.`;
}

export async function GET(request: Request) {
  const scoped = await requireApiTenantTab(request, "ask-mike");
  if (!scoped.ok) return scoped.response;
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
    const scoped = await requireApiTenantTab(request, "ask-mike");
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
    const ctx: AskContext = {
      request: request,
      companyTag: companyTag,
      year: year,
      month: month,
      salesman: salesman,
      branch: branch,
    };

    const messages: any[] = [
      { role: "system", content: systemPrompt(year, month, salesman, branch) },
      ...history.map((m) => ({ role: m.role, content: m.content })),
      { role: "user", content: question },
    ];

    const tools = openaiAskTools();
    let answer = "";
    let sources: AskSource[] = [];

    for (let i = 0; i < 8; i++) {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: model,
          temperature: 0.1,
          messages: messages,
          tools: tools,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        return NextResponse.json(
          { error: data.error?.message || "OpenAI request failed" },
          { status: 500 }
        );
      }

      const msg = data.choices && data.choices[0] && data.choices[0].message;
      if (!msg) {
        return NextResponse.json({ error: "No response from Mike" }, { status: 500 });
      }

      if (msg.tool_calls && msg.tool_calls.length) {
        messages.push({ role: "assistant", content: msg.content || "", tool_calls: msg.tool_calls });
        for (let c = 0; c < msg.tool_calls.length; c++) {
          const call = msg.tool_calls[c];
          const args = parseArgs(call.function && call.function.arguments);
          const result = await runAskTool(String((call.function && call.function.name) || ""), ctx, args);
          sources = mergeAskSources(sources, result.sources);
          messages.push({
            role: "tool",
            tool_call_id: call.id,
            content: JSON.stringify(result),
          });
        }
        continue;
      }

      answer = String(msg.content || "").trim();
      break;
    }

    if (!answer) {
      answer = "I could not complete that question from the dashboards. Try a specific KPI such as YTD GP%, open PO $, or AR overdue.";
    }

    return NextResponse.json({ answer: answer, sources: sources.slice(0, 6), chart: null });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
