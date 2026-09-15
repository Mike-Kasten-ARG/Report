"use client";

import { useEffect, useRef, useState } from "react";
import MikeChart, { type MikeChartSpec } from "./MikeChart";

type Source = { label: string; href: string };
type Msg = { role: "user" | "assistant"; content: string; chart?: MikeChartSpec | null; sources?: Source[] };

export default function AskMike({
  open,
  onClose,
  year,
  month,
  salesman,
  branch,
}: {
  open: boolean;
  onClose: () => void;
  year: string;
  month: string;
  salesman: string;
  branch: string;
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

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, open]);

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
        body: JSON.stringify({ question: text, year, month, salesman, branch, history }),
      });
      const data = await res.json();
      setMessages([
        ...next,
        {
          role: "assistant",
          content: data.error || data.answer || "No answer",
          chart: data.chart || null,
          sources: Array.isArray(data.sources) ? data.sources : [],
        },
      ]);
    } catch (e: any) {
      setMessages([...next, { role: "assistant", content: e.message || "Ask Mike failed" }]);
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
                  m.role === "user" ? "bg-[#c2185b] text-white" : "bg-m-card text-m-text border border-m-border"
                }`}
              >
                {m.content}
              </div>
              {m.chart && m.role === "assistant" && <MikeChart chart={m.chart} />}
              {m.role === "assistant" && m.sources && m.sources.length ? (
                <div className="mt-2 flex flex-wrap gap-1 justify-start">
                  {m.sources.slice(0, 3).map((src, j) => (
                    <a
                      key={j}
                      href={src.href}
                      className="text-[10px] px-2 py-0.5 rounded border border-m-border text-m-text-muted hover:text-white hover:border-m-accent/50"
                    >
                      {src.label}
                    </a>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
          {loading && <p className="text-sm text-m-text-muted">Mike is querying the dashboards…</p>}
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
            className="w-full bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white mb-3 focus:outline-none focus:border-[#c2185b]"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2 rounded bg-[#c2185b] text-white text-sm font-medium disabled:opacity-50"
          >
            {loading ? "Asking…" : "Ask Mike"}
          </button>
        </form>
      </section>
    </div>
  );
}
