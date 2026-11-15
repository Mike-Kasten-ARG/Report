"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { useInvoiceQuery } from "../lib/useInvoiceQuery";
import {
  DEFAULT_AMOUNTS,
  type Amounts,
  type DashPrompt,
  type PromptInput,
  type PromptSection,
} from "../lib/whatIf/promptCatalog";
import { formatMoney } from "../lib/format/display";
import { encodeWhatIf, parseWhatIfQuestion, type WhatIfScenario } from "../lib/whatIf/scenario";

function stepFor(input: PromptInput) {
  if (input.step) return input.step;
  return 1;
}

function formatPromptAmount(input: PromptInput, value: number) {
  if (input.prefix === "$") return formatMoney(value, { digits: 0 });
  if (input.suffix === "%") return String(value) + "%";
  if (input.suffix) return String(value) + " " + input.suffix;
  return String(value);
}

function PromptGrid({
  prompts,
  amounts,
  setAmounts,
  companyName,
  setCompanyName,
  onRun,
  action,
}: {
  prompts: DashPrompt[];
  amounts: Amounts;
  setAmounts: (next: Amounts) => void;
  companyName: string;
  setCompanyName: (next: string) => void;
  onRun: (scenario: WhatIfScenario) => void;
  action: string;
}) {
  function valueFor(input: PromptInput) {
    const n = amounts[input.id];
    return typeof n === "number" ? n : input.defaultValue;
  }

  function setValue(input: PromptInput, value: number) {
    const next = Object.assign({}, amounts) as Amounts;
    next[input.id] = value;
    setAmounts(next);
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {prompts.map((prompt) => (
        <div key={prompt.id} className="rounded-lg border border-m-border bg-m-card p-4">
          <h3 className="text-sm font-semibold text-white">{prompt.title}</h3>
          <p className="mt-1 text-xs text-m-text">{prompt.blurb}</p>
          {prompt.input ? (
            <div className="mt-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-m-text">{prompt.input.label}</span>
                <span className="font-medium text-white">{formatPromptAmount(prompt.input, valueFor(prompt.input))}</span>
              </div>
              <input
                type="range"
                className="score-slider mt-2"
                min={prompt.input.min}
                max={prompt.input.max}
                step={stepFor(prompt.input)}
                value={valueFor(prompt.input)}
                aria-label={prompt.input.label}
                aria-valuetext={formatPromptAmount(prompt.input, valueFor(prompt.input))}
                onChange={(event) => {
                  const n = Number(event.target.value);
                  if (Number.isFinite(n)) setValue(prompt.input!, n);
                }}
              />
            </div>
          ) : null}
          {prompt.nameInput ? (
            <label className="mt-3 flex items-center gap-2 text-xs text-m-text">
              <span className="sr-only">{prompt.nameInput.label}</span>
              <input
                type="text"
                value={companyName}
                placeholder={prompt.nameInput.placeholder}
                onChange={(event) => setCompanyName(event.target.value)}
                className="w-full rounded-lg border border-m-border bg-m-dark px-2 py-2 text-sm text-white"
              />
            </label>
          ) : null}
          <button
            type="button"
            className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-m-border px-3 py-2 text-sm text-white hover:border-m-accent"
            onClick={() =>
              onRun(prompt.scenario(prompt.input ? valueFor(prompt.input) : 1, companyName))
            }
          >
            {action}
          </button>
        </div>
      ))}
    </div>
  );
}

export function WhatIfPromptPage({
  title,
  blurb,
  examples,
  sections,
  destForQuestion,
  parseHint,
}: {
  title: string;
  blurb: string;
  examples: string[];
  sections: PromptSection[];
  destForQuestion: (scenario: WhatIfScenario) => string | null;
  parseHint: string;
}) {
  const router = useRouter();
  const { hrefSuffix } = useInvoiceQuery();
  const [question, setQuestion] = useState(examples[0] || "");
  const [error, setError] = useState("");
  const [amounts, setAmounts] = useState<Amounts>(Object.assign({}, DEFAULT_AMOUNTS));
  const [companyName, setCompanyName] = useState("");

  function queryParams(scenario: WhatIfScenario) {
    const params = new URLSearchParams(hrefSuffix.startsWith("?") ? hrefSuffix.slice(1) : "");
    params.set("whatIf", encodeWhatIf(scenario));
    return params.toString();
  }

  function openPath(path: string, scenario: WhatIfScenario) {
    setError("");
    router.push(path + "?" + queryParams(scenario));
  }

  function runQuestion(text: string) {
    const scenario = parseWhatIfQuestion(text);
    if (!scenario) {
      setError(parseHint);
      return;
    }
    const dest = destForQuestion(scenario);
    if (!dest) {
      setError(parseHint);
      return;
    }
    openPath(dest, scenario);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    runQuestion(question);
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-2 text-2xl font-bold text-white">{title}</h1>
      <p className="mb-6 text-sm text-m-text">{blurb}</p>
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
        {examples.map((example) => (
          <button
            key={example}
            type="button"
            onClick={() => {
              setQuestion(example);
              runQuestion(example);
            }}
            className="min-h-11 rounded-full border border-m-border px-3 py-2 text-left text-xs text-m-text hover:border-m-accent hover:text-white"
          >
            {example}
          </button>
        ))}
      </div>
      {sections.map((section) => (
        <div key={section.heading}>
          <h2 className="mb-2 mt-10 text-lg font-semibold text-white">{section.heading}</h2>
          <p className="mb-4 text-sm text-m-text">{section.blurb}</p>
          <PromptGrid
            prompts={section.prompts}
            amounts={amounts}
            setAmounts={setAmounts}
            companyName={companyName}
            setCompanyName={setCompanyName}
            onRun={(scenario) => {
              if (scenario.kind === "ret-company-avg" && !String(scenario.name || "").trim()) {
                setError("Type a company name.");
                return;
              }
              openPath(section.dest, scenario);
            }}
            action={section.action}
          />
        </div>
      ))}
    </div>
  );
}
