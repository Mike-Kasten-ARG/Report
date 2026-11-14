"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { useInvoiceQuery } from "../lib/useInvoiceQuery";
import { encodeWhatIf, parseWhatIfQuestion, type WhatIfScenario } from "../lib/whatIf/scenario";

const EXAMPLES = [
  "What if my GP was 5 points higher, how would it impact sales?",
  "What if prices were 3% higher?",
  "What if sales were 10% higher and margin stayed the same?",
  "What if costs dropped 2%?",
];

type OpenOrderPrompt = {
  id: string;
  title: string;
  blurb: string;
  scenario: (x: number) => WhatIfScenario;
  input?: { label: string; suffix: string; min: number; max: number; defaultValue: number };
};

const OPEN_ORDER_PROMPTS: OpenOrderPrompt[] = [
  {
    id: "clear-older",
    title: "Clear orders older than X days",
    blurb: "Aged open orders past the cutoff leave the book.",
    input: { label: "Days", suffix: "days", min: 1, max: 730, defaultValue: 90 },
    scenario: function (x) {
      return { kind: "oo-clear-older", amount: x, hold: "cost" };
    },
  },
  {
    id: "cancel-bo",
    title: "Cancel X% of backorders",
    blurb: "Backorder dollars and qty drop by that percent. Shippable stays.",
    input: { label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 25 },
    scenario: function (x) {
      return { kind: "oo-cancel-bo", amount: x, hold: "cost" };
    },
  },
  {
    id: "cost-up",
    title: "Increase costs by X%",
    blurb: "Open merchandise stays. Gross profit absorbs the extra cost.",
    input: { label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 5 },
    scenario: function (x) {
      return { kind: "cost-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "ship-shippable",
    title: "Ship all shippable orders",
    blurb: "Shippable work leaves the open book. Backorders remain.",
    scenario: function () {
      return { kind: "oo-ship-shippable", amount: 1, hold: "cost" };
    },
  },
  {
    id: "lose-largest",
    title: "Lose largest customer",
    blurb: "The top open-order account is removed from the book.",
    scenario: function () {
      return { kind: "oo-lose-largest", amount: 1, hold: "cost" };
    },
  },
  {
    id: "prioritize-margin",
    title: "Prioritize highest-margin orders",
    blurb: "At-or-above house GP% ships first. The leftover book is below-house margin.",
    scenario: function () {
      return { kind: "oo-prioritize-margin", amount: 1, hold: "cost" };
    },
  },
  {
    id: "warehouse-capacity",
    title: "Increase warehouse capacity",
    blurb: "Every backorder becomes shippable. Open dollars stay; the BO report clears.",
    scenario: function () {
      return { kind: "oo-warehouse-capacity", amount: 1, hold: "cost" };
    },
  },
  {
    id: "supplier-delay",
    title: "Simulate supplier delays",
    blurb: "Shippable turns into backorder. Aging shifts one bucket older.",
    scenario: function () {
      return { kind: "oo-supplier-delay", amount: 1, hold: "cost" };
    },
  },
];

export default function WhatIfPage() {
  const router = useRouter();
  const { hrefSuffix } = useInvoiceQuery();
  const [question, setQuestion] = useState(EXAMPLES[0]);
  const [error, setError] = useState("");
  const [days, setDays] = useState(90);
  const [cancelPct, setCancelPct] = useState(25);
  const [costPct, setCostPct] = useState(5);

  function queryParams(scenario: WhatIfScenario) {
    const params = new URLSearchParams(hrefSuffix.startsWith("?") ? hrefSuffix.slice(1) : "");
    params.set("whatIf", encodeWhatIf(scenario));
    return params.toString();
  }

  function openInvoice(text: string) {
    const scenario = parseWhatIfQuestion(text);
    if (!scenario) {
      setError("Say what should change. For example: gross profit 5 points higher, prices 3% higher, or sales 10% higher.");
      return;
    }
    setError("");
    router.push("/what-if/invoice/overview?" + queryParams(scenario));
  }

  function openOrders(scenario: WhatIfScenario) {
    setError("");
    router.push("/what-if/open-orders/orders?" + queryParams(scenario));
  }

  function amountFor(prompt: OpenOrderPrompt) {
    if (prompt.id === "clear-older") return days;
    if (prompt.id === "cancel-bo") return cancelPct;
    if (prompt.id === "cost-up") return costPct;
    return 1;
  }

  function setAmountFor(prompt: OpenOrderPrompt, value: number) {
    if (prompt.id === "clear-older") setDays(value);
    else if (prompt.id === "cancel-bo") setCancelPct(value);
    else if (prompt.id === "cost-up") setCostPct(value);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const scenario = parseWhatIfQuestion(question);
    if (!scenario) {
      setError("Say what should change. For example: clear orders older than 90 days, or cancel 25% of backorders.");
      return;
    }
    if (String(scenario.kind).indexOf("oo-") === 0) openOrders(scenario);
    else openInvoice(question);
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-2 text-2xl font-bold text-white">What If?</h1>
      <p className="mb-6 text-sm text-m-text">
        Ask in plain English, or pick an Open Orders prompt. Invoice dashboards rebuild GP, price, cost, and volume.
        Open Orders prompts clear aged work, cancel backorders, ship shippable, and the rest of the list below.
      </p>
      <form onSubmit={onSubmit} className="rounded-lg border border-m-border bg-m-card p-4">
        <label htmlFor="what-if-q" className="mb-2 block text-sm font-medium text-white">
          Your question
        </label>
        <textarea
          id="what-if-q"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          rows={3}
          className="w-full rounded-lg border border-m-border bg-m-dark px-3 py-2 text-sm text-white"
        />
        {error ? (
          // what-if-form-error: local parse message, not a tenant API box
          <p className="mt-2 text-sm text-red-300" role="alert">
            {error}
          </p>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="submit"
            className="inline-flex min-h-11 items-center rounded-lg bg-m-accent px-4 py-2 text-sm font-medium text-m-on-accent"
          >
            Build the dashboards
          </button>
        </div>
      </form>
      <div className="mt-4 flex flex-wrap gap-2">
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            onClick={() => {
              setQuestion(example);
              openInvoice(example);
            }}
            className="min-h-11 rounded-full border border-m-border px-3 py-2 text-left text-xs text-m-text hover:border-m-accent hover:text-white"
          >
            {example}
          </button>
        ))}
      </div>

      <h2 className="mb-2 mt-10 text-lg font-semibold text-white">Open Orders</h2>
      <p className="mb-4 text-sm text-m-text">
        These rebuild Open Orders, Backorder Report, Quotes, and Customer Breakdown. Type a number where the prompt
        needs X.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {OPEN_ORDER_PROMPTS.map((prompt) => (
          <div key={prompt.id} className="rounded-lg border border-m-border bg-m-card p-4">
            <h3 className="text-sm font-semibold text-white">{prompt.title}</h3>
            <p className="mt-1 text-xs text-m-text">{prompt.blurb}</p>
            {prompt.input ? (
              <label className="mt-3 flex items-center gap-2 text-xs text-m-text">
                <span className="sr-only">{prompt.input.label}</span>
                <input
                  type="number"
                  min={prompt.input.min}
                  max={prompt.input.max}
                  value={amountFor(prompt)}
                  onChange={(event) => {
                    const n = Number(event.target.value);
                    if (Number.isFinite(n)) setAmountFor(prompt, n);
                  }}
                  className="w-24 rounded-lg border border-m-border bg-m-dark px-2 py-2 text-sm text-white"
                />
                <span>{prompt.input.suffix}</span>
              </label>
            ) : null}
            <button
              type="button"
              className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-m-border px-3 py-2 text-sm text-white hover:border-m-accent"
              onClick={() => openOrders(prompt.scenario(amountFor(prompt)))}
            >
              Rebuild open orders
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
