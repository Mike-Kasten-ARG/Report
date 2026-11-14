"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { useInvoiceQuery } from "../lib/useInvoiceQuery";
import {
  encodeWhatIf,
  isOpenOrderWhatIfKind,
  isQuoteWhatIfKind,
  parseWhatIfQuestion,
  type WhatIfScenario,
} from "../lib/whatIf/scenario";

const EXAMPLES = [
  "What if my GP was 5 points higher, how would it impact sales?",
  "What if prices were 3% higher?",
  "What if sales were 10% higher and margin stayed the same?",
  "What if costs dropped 2%?",
];

type PromptInput = { id: string; label: string; suffix: string; min: number; max: number; defaultValue: number };

type DashPrompt = {
  id: string;
  title: string;
  blurb: string;
  scenario: (x: number) => WhatIfScenario;
  input?: PromptInput;
};

const INVOICE_PROMPTS: DashPrompt[] = [
  {
    id: "inv-gp",
    title: "GP X points higher",
    blurb: "Product cost stays. Selling price and merchandise sales move.",
    input: { id: "gpPts", label: "Points", suffix: "pts", min: 1, max: 80, defaultValue: 5 },
    scenario: function (x) {
      return { kind: "gp-points", amount: x, hold: "cost" };
    },
  },
  {
    id: "inv-price",
    title: "Prices X% higher",
    blurb: "Selling prices move. Product cost stays.",
    input: { id: "pricePct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 3 },
    scenario: function (x) {
      return { kind: "price-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "inv-sales",
    title: "Sales X% higher, margin stays",
    blurb: "Merchandise sales and GP dollars move together. GP% stays.",
    input: { id: "salesPct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 10 },
    scenario: function (x) {
      return { kind: "sales-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "inv-cost-down",
    title: "Costs drop X%",
    blurb: "Product cost falls. Selling prices stay, so GP rises.",
    input: { id: "costDownPct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 2 },
    scenario: function (x) {
      return { kind: "cost-pct", amount: -x, hold: "cost" };
    },
  },
];

const OPEN_ORDER_PROMPTS: DashPrompt[] = [
  {
    id: "clear-older",
    title: "Clear orders older than X days",
    blurb: "Aged open orders past the cutoff leave the book.",
    input: { id: "days", label: "Days", suffix: "days", min: 1, max: 730, defaultValue: 90 },
    scenario: function (x) {
      return { kind: "oo-clear-older", amount: x, hold: "cost" };
    },
  },
  {
    id: "cancel-bo",
    title: "Cancel X% of backorders",
    blurb: "Backorder dollars and qty drop by that percent. Shippable stays.",
    input: { id: "cancelPct", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 25 },
    scenario: function (x) {
      return { kind: "oo-cancel-bo", amount: x, hold: "cost" };
    },
  },
  {
    id: "cost-up",
    title: "Increase costs by X%",
    blurb: "Open merchandise stays. Gross profit absorbs the extra cost.",
    input: { id: "costPct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 5 },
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

const BACKORDER_PROMPTS: DashPrompt[] = [
  {
    id: "bo-cancel",
    title: "Cancel X% of backorders",
    blurb: "BO $ and qty drop by that percent. Shippable work is unchanged.",
    input: { id: "cancelPct", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 25 },
    scenario: function (x) {
      return { kind: "oo-cancel-bo", amount: x, hold: "cost" };
    },
  },
  {
    id: "bo-warehouse",
    title: "Increase warehouse capacity",
    blurb: "Every backorder becomes shippable. The Backorder Report clears.",
    scenario: function () {
      return { kind: "oo-warehouse-capacity", amount: 1, hold: "cost" };
    },
  },
  {
    id: "bo-supplier",
    title: "Simulate supplier delays",
    blurb: "Shippable turns into backorder on the open book. BO lines stay.",
    scenario: function () {
      return { kind: "oo-supplier-delay", amount: 1, hold: "cost" };
    },
  },
  {
    id: "bo-cost",
    title: "Increase costs by X%",
    blurb: "Backorder selling dollars stay. Gross profit absorbs the extra cost.",
    input: { id: "costPct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 5 },
    scenario: function (x) {
      return { kind: "cost-pct", amount: x, hold: "cost" };
    },
  },
];

const QUOTE_PROMPTS: DashPrompt[] = [
  {
    id: "quote-convert",
    title: "Convert X% of open quotes",
    blurb: "That share of open quotes moves to converted. Quoted $ stays; open $ drops.",
    input: { id: "convertPct", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 20 },
    scenario: function (x) {
      return { kind: "quote-convert", amount: x, hold: "cost" };
    },
  },
  {
    id: "quote-lose",
    title: "Lose largest customer",
    blurb: "The top quote account leaves the book.",
    scenario: function () {
      return { kind: "oo-lose-largest", amount: 1, hold: "cost" };
    },
  },
  {
    id: "quote-cost",
    title: "Increase costs by X%",
    blurb: "Quoted selling dollars stay. Gross profit absorbs the extra cost.",
    input: { id: "costPct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 5 },
    scenario: function (x) {
      return { kind: "cost-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "quote-price",
    title: "Raise prices by X%",
    blurb: "Quoted dollars move with price. Product cost stays.",
    input: { id: "pricePct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 3 },
    scenario: function (x) {
      return { kind: "price-pct", amount: x, hold: "cost" };
    },
  },
];

const CUSTOMER_PROMPTS: DashPrompt[] = [
  {
    id: "cust-lose",
    title: "Lose largest customer",
    blurb: "The top quote customer is removed from the ranking.",
    scenario: function () {
      return { kind: "oo-lose-largest", amount: 1, hold: "cost" };
    },
  },
  {
    id: "cust-convert",
    title: "Convert X% of open quotes",
    blurb: "Fulfillment rises by that share of each customer's still-open quotes.",
    input: { id: "convertPct", label: "Percent", suffix: "%", min: 1, max: 100, defaultValue: 20 },
    scenario: function (x) {
      return { kind: "quote-convert", amount: x, hold: "cost" };
    },
  },
  {
    id: "cust-cost",
    title: "Increase costs by X%",
    blurb: "Quote dollars stay. Gross profit absorbs the extra cost.",
    input: { id: "costPct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 5 },
    scenario: function (x) {
      return { kind: "cost-pct", amount: x, hold: "cost" };
    },
  },
  {
    id: "cust-price",
    title: "Raise prices by X%",
    blurb: "Average quote $ and ranked quote dollars move with price.",
    input: { id: "pricePct", label: "Percent", suffix: "%", min: 1, max: 90, defaultValue: 3 },
    scenario: function (x) {
      return { kind: "price-pct", amount: x, hold: "cost" };
    },
  },
];

type Amounts = {
  gpPts: number;
  salesPct: number;
  costDownPct: number;
  days: number;
  cancelPct: number;
  costPct: number;
  convertPct: number;
  pricePct: number;
};

function destForScenario(scenario: WhatIfScenario) {
  if (isQuoteWhatIfKind(scenario.kind)) return "/what-if/open-orders/quotes";
  if (isOpenOrderWhatIfKind(scenario.kind)) return "/what-if/open-orders/orders";
  return "/what-if/invoice/overview";
}

function PromptGrid({
  prompts,
  amounts,
  setAmounts,
  onRun,
  action,
}: {
  prompts: DashPrompt[];
  amounts: Amounts;
  setAmounts: (next: Amounts) => void;
  onRun: (scenario: WhatIfScenario) => void;
  action: string;
}) {
  function valueFor(input: PromptInput) {
    if (input.id === "gpPts") return amounts.gpPts;
    if (input.id === "salesPct") return amounts.salesPct;
    if (input.id === "costDownPct") return amounts.costDownPct;
    if (input.id === "days") return amounts.days;
    if (input.id === "cancelPct") return amounts.cancelPct;
    if (input.id === "costPct") return amounts.costPct;
    if (input.id === "convertPct") return amounts.convertPct;
    if (input.id === "pricePct") return amounts.pricePct;
    return input.defaultValue;
  }

  function setValue(input: PromptInput, value: number) {
    if (input.id === "gpPts") setAmounts(Object.assign({}, amounts, { gpPts: value }));
    else if (input.id === "salesPct") setAmounts(Object.assign({}, amounts, { salesPct: value }));
    else if (input.id === "costDownPct") setAmounts(Object.assign({}, amounts, { costDownPct: value }));
    else if (input.id === "days") setAmounts(Object.assign({}, amounts, { days: value }));
    else if (input.id === "cancelPct") setAmounts(Object.assign({}, amounts, { cancelPct: value }));
    else if (input.id === "costPct") setAmounts(Object.assign({}, amounts, { costPct: value }));
    else if (input.id === "convertPct") setAmounts(Object.assign({}, amounts, { convertPct: value }));
    else if (input.id === "pricePct") setAmounts(Object.assign({}, amounts, { pricePct: value }));
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {prompts.map((prompt) => (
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
                value={valueFor(prompt.input)}
                onChange={(event) => {
                  const n = Number(event.target.value);
                  if (Number.isFinite(n)) setValue(prompt.input!, n);
                }}
                className="w-24 rounded-lg border border-m-border bg-m-dark px-2 py-2 text-sm text-white"
              />
              <span>{prompt.input.suffix}</span>
            </label>
          ) : null}
          <button
            type="button"
            className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-m-border px-3 py-2 text-sm text-white hover:border-m-accent"
            onClick={() => onRun(prompt.scenario(prompt.input ? valueFor(prompt.input) : 1))}
          >
            {action}
          </button>
        </div>
      ))}
    </div>
  );
}

export default function WhatIfPage() {
  const router = useRouter();
  const { hrefSuffix } = useInvoiceQuery();
  const [question, setQuestion] = useState(EXAMPLES[0]);
  const [error, setError] = useState("");
  const [amounts, setAmounts] = useState<Amounts>({
    gpPts: 5,
    salesPct: 10,
    costDownPct: 2,
    days: 90,
    cancelPct: 25,
    costPct: 5,
    convertPct: 20,
    pricePct: 3,
  });

  function queryParams(scenario: WhatIfScenario) {
    const params = new URLSearchParams(hrefSuffix.startsWith("?") ? hrefSuffix.slice(1) : "");
    params.set("whatIf", encodeWhatIf(scenario));
    return params.toString();
  }

  function openPath(path: string, scenario: WhatIfScenario) {
    setError("");
    router.push(path + "?" + queryParams(scenario));
  }

  function openInvoice(text: string) {
    const scenario = parseWhatIfQuestion(text);
    if (!scenario) {
      setError("Say what should change. For example: gross profit 5 points higher, prices 3% higher, or sales 10% higher.");
      return;
    }
    openPath("/what-if/invoice/overview", scenario);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const scenario = parseWhatIfQuestion(question);
    if (!scenario) {
      setError("Say what should change. For example: clear orders older than 90 days, or convert 20% of open quotes.");
      return;
    }
    openPath(destForScenario(scenario), scenario);
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-2 text-2xl font-bold text-white">What If?</h1>
      <p className="mb-6 text-sm text-m-text">
        Ask in plain English, or pick an Invoice, Open Orders, Backorders, Quotes, or Customer Breakdown prompt.
        Invoice cards rebuild GP, price, cost, and volume. The others rebuild the live order book.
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

      <h2 className="mb-2 mt-10 text-lg font-semibold text-white">Invoice</h2>
      <p className="mb-4 text-sm text-m-text">
        Rebuilds Overview, Margin, Trends, products, customers, states, and ship via. Type a number where the prompt
        needs X.
      </p>
      <PromptGrid
        prompts={INVOICE_PROMPTS}
        amounts={amounts}
        setAmounts={setAmounts}
        onRun={(scenario) => openPath("/what-if/invoice/overview", scenario)}
        action="Rebuild invoice"
      />

      <h2 className="mb-2 mt-10 text-lg font-semibold text-white">Open Orders</h2>
      <p className="mb-4 text-sm text-m-text">Rebuilds the Open Orders book. Type a number where the prompt needs X.</p>
      <PromptGrid
        prompts={OPEN_ORDER_PROMPTS}
        amounts={amounts}
        setAmounts={setAmounts}
        onRun={(scenario) => openPath("/what-if/open-orders/orders", scenario)}
        action="Rebuild open orders"
      />

      <h2 className="mb-2 mt-10 text-lg font-semibold text-white">Backorders</h2>
      <p className="mb-4 text-sm text-m-text">Rebuilds the Backorder Report from the same live BO lines.</p>
      <PromptGrid
        prompts={BACKORDER_PROMPTS}
        amounts={amounts}
        setAmounts={setAmounts}
        onRun={(scenario) => openPath("/what-if/open-orders/backorders", scenario)}
        action="Rebuild backorders"
      />

      <h2 className="mb-2 mt-10 text-lg font-semibold text-white">Quotes</h2>
      <p className="mb-4 text-sm text-m-text">Rebuilds quoted dollars, open quotes, and conversion.</p>
      <PromptGrid
        prompts={QUOTE_PROMPTS}
        amounts={amounts}
        setAmounts={setAmounts}
        onRun={(scenario) => openPath("/what-if/open-orders/quotes", scenario)}
        action="Rebuild quotes"
      />

      <h2 className="mb-2 mt-10 text-lg font-semibold text-white">Customer Breakdown</h2>
      <p className="mb-4 text-sm text-m-text">Rebuilds ranked quote customers, fulfillment, and average quote $.</p>
      <PromptGrid
        prompts={CUSTOMER_PROMPTS}
        amounts={amounts}
        setAmounts={setAmounts}
        onRun={(scenario) => openPath("/what-if/open-orders/customer-breakdown", scenario)}
        action="Rebuild customer breakdown"
      />
    </div>
  );
}
