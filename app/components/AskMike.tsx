"use client";

import { useEffect, useRef, useState } from "react";
import { ASK_EVAL_CASES } from "../lib/askEval";
import MikeChart, { type MikeChartSpec } from "./MikeChart";

type Source = { label: string; href: string; metric?: string };
type NextStep = { label: string; href: string };
type Msg = {
  role: "user" | "assistant";
  content: string;
  chart?: MikeChartSpec | null;
  sources?: Source[];
  nextSteps?: NextStep[];
  error?: boolean;
  retryQuestion?: string;
};

const STARTERS = ASK_EVAL_CASES.map(function (row) {
  return { label: row.chip, question: row.question };
});

function errorCopy(status: number, message: string) {
  if (status === 401 || status === 403) {
    return "Ask Mike is not available for this user or tenant. Check that you are signed in and have Ask Mike access.";
  }
  if (status === 503) {
    return message || "Ask Mike has no model credentials right now. Ask an admin to set OPENAI_API_KEY or AI Gateway, then retry.";
  }
  if (status === 400) {
    return message || "Ask a question first.";
  }
  return message || "Ask Mike could not reach the dashboards. Retry, or open the matching dash from the sidebar.";
}

export default function AskMike({
  open,
  onClose,
  year,
  month,
  salesman,
  branch,
  customer,
  vendor,
  pendingQuestion,
  onPendingConsumed,
}: {
  open: boolean;
  onClose: () => void;
  year: string;
  month: string;
  salesman: string;
  branch: string;
  customer?: string;
  vendor?: string;
  pendingQuestion?: string;
  onPendingConsumed?: () => void;
}) {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([
    {
      role: "assistant",
      content:
        "I'm Mike. Ask about invoices, margin, scorecards, purchasing, returns, inventory, operations, orders, AR/AP, or GL. I only quote numbers the dashboards already compute.",
    },
  ]);
  const bottomRef = useRef<HTMLDivElement>(null);
  const onlyWelcome = messages.length === 1 && messages[0].role === "assistant";

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, open]);

  useEffect(() => {
    if (!open) return;
    const next = String(pendingQuestion || "").trim();
    if (!next || loading) return;
    send(next);
    if (onPendingConsumed) onPendingConsumed();
  }, [open, pendingQuestion]);

  async function send(question?: string) {
    const text = (question ?? input).trim();
    if (!text || loading) return;
    setInput("");
    const next = [...messages, { role: "user" as const, content: text }];
    setMessages(next);
    setLoading(true);
    try {
      const history = next
        .filter((m) => m.content && m.role)
        .slice(0, -1)
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.content }));
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: text,
          year,
          month,
          salesman,
          branch,
          customer: customer || "",
          vendor: vendor || "",
          history,
        }),
      });
      let data: any = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }
      if (!res.ok) {
        setMessages([
          ...next,
          {
            role: "assistant",
            content: errorCopy(res.status, String(data.error || "")),
            error: true,
            retryQuestion: text,
          },
        ]);
        return;
      }
      const answer = String(data.answer || "").trim();
      setMessages([
        ...next,
        {
          role: "assistant",
          content: answer || "I do not have that number from the dashboards. Try one of the dashes below.",
          chart: data.chart || null,
          sources: Array.isArray(data.sources) ? data.sources : [],
          nextSteps: Array.isArray(data.nextSteps) ? data.nextSteps : [],
          error: !answer,
        },
      ]);
    } catch (e: any) {
      setMessages([
        ...next,
        {
          role: "assistant",
          content: e.message || "Ask Mike could not reach the server. Check your connection and retry.",
          error: true,
          retryQuestion: text,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex justify-end">
      <button className="flex-1 bg-black/50" onClick={onClose} aria-label="Close Ask Mike" />
      <section className="w-full max-w-lg h-full bg-m-sidebar border-l border-m-border flex flex-col">
        <header className="p-4 border-b border-m-border flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">Ask Mike</h2>
            <p className="text-xs text-m-text-muted">
              Tenant data · year {year} · month {month} · salesman {salesman} · branch {branch}
              {customer ? " · customer " + customer : ""}
              {vendor ? " · vendor " + vendor : ""}
            </p>
          </div>
          <button onClick={onClose} className="text-m-text hover:text-white px-2 py-1">
            Close
          </button>
        </header>
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((m, i) => (
            <div key={i} className={m.role === "user" ? "text-right" : "text-left"}>
              <div
                className={`inline-block max-w-[95%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap ${
                  m.role === "user"
                    ? "bg-m-accent text-m-on-accent"
                    : m.error
                    ? "bg-[#3a1520] text-[#ffb4c6] border border-m-accent/70"
                    : "bg-m-card text-m-text border border-m-border"
                }`}
              >
                {m.content}
              </div>
              {m.role === "assistant" && m.error && m.retryQuestion ? (
                <div className="mt-2">
                  <button
                    type="button"
                    onClick={() => send(m.retryQuestion)}
                    className="text-[11px] px-2 py-1 rounded border border-m-accent/60 text-[#ffb4c6] hover:text-white"
                  >
                    Retry
                  </button>
                </div>
              ) : null}
              {m.chart && m.role === "assistant" && <MikeChart chart={m.chart} />}
              {m.role === "assistant" && m.sources && m.sources.length ? (
                <div className="mt-2 flex flex-wrap gap-1 justify-start">
                  {m.sources.slice(0, 6).map((src, j) => (
                    <a
                      key={j}
                      href={src.href}
                      title={src.metric || src.label}
                      className="text-[10px] px-2 py-0.5 rounded-full border border-m-border bg-m-card text-m-text-muted hover:text-white hover:border-m-accent/50"
                    >
                      from {src.label}
                    </a>
                  ))}
                </div>
              ) : null}
              {m.role === "assistant" && m.nextSteps && m.nextSteps.length ? (
                <div className="mt-2 space-y-1">
                  <p className="text-[10px] uppercase tracking-wide text-m-text-muted">Next steps</p>
                  {m.nextSteps.slice(0, 3).map((item, j) => (
                    <a
                      key={j}
                      href={item.href}
                      className="block text-xs px-2 py-1.5 rounded border border-m-border bg-m-dark text-m-text hover:text-white hover:border-m-accent/60"
                    >
                      {item.label}
                    </a>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
          {onlyWelcome && !loading ? (
            <div>
              <p className="text-[10px] uppercase tracking-wide text-m-text-muted mb-2">Try a grounded question</p>
              <div className="flex flex-wrap gap-1.5">
                {STARTERS.map((starter) => (
                  <button
                    key={starter.label}
                    type="button"
                    onClick={() => send(starter.question)}
                    className="text-[11px] px-2 py-1 rounded-full border border-m-border text-m-text-muted hover:text-white hover:border-m-accent/50"
                  >
                    {starter.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {loading && (
            <div className="rounded-lg border border-m-border bg-m-card px-3 py-2 text-sm text-m-text-muted">
              Mike is querying the tenant dashboards…
            </div>
          )}
          <div ref={bottomRef} />
        </div>
        <form
          className="p-4 border-t border-m-border"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={3}
            placeholder="e.g. YTD GP%, top return customers, open PO $, AR overdue"
            className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white mb-3 focus:outline-none focus:border-m-accent"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2 rounded bg-m-accent text-m-on-accent text-sm font-medium disabled:opacity-50"
          >
            {loading ? "Asking…" : "Ask Mike"}
          </button>
        </form>
      </section>
    </div>
  );
}
