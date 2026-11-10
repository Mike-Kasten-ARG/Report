"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { useInvoiceQuery } from "../lib/useInvoiceQuery";
import { encodeWhatIf, parseWhatIfQuestion } from "../lib/whatIf/scenario";

const EXAMPLES = [
  "What if my GP was 5 points higher, how would it impact sales?",
  "What if prices were 3% higher?",
  "What if sales were 10% higher and margin stayed the same?",
  "What if costs dropped 2%?",
];

export default function WhatIfPage() {
  const router = useRouter();
  const { hrefSuffix } = useInvoiceQuery();
  const [question, setQuestion] = useState(EXAMPLES[0]);
  const [error, setError] = useState("");

  function openQuestion(text: string) {
    const scenario = parseWhatIfQuestion(text);
    if (!scenario) {
      setError("Say what should change. For example: gross profit 5 points higher, prices 3% higher, or sales 10% higher.");
      return;
    }
    setError("");
    const params = new URLSearchParams(hrefSuffix.startsWith("?") ? hrefSuffix.slice(1) : "");
    params.set("whatIf", encodeWhatIf(scenario));
    router.push("/what-if/invoice/overview?" + params.toString());
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    openQuestion(question);
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-2 text-2xl font-bold text-white">What If?</h1>
      <p className="mb-6 text-sm text-m-text">
        Ask in plain English. The invoice dashboards rebuild with that change: overview, margin, trends, products,
        customers, states, and ship via.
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
        <button
          type="submit"
          className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-m-accent px-4 py-2 text-sm font-medium text-m-on-accent"
        >
          Build the invoice dashboards
        </button>
      </form>
      <div className="mt-4 flex flex-wrap gap-2">
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            onClick={() => {
              setQuestion(example);
              openQuestion(example);
            }}
            className="min-h-11 rounded-full border border-m-border px-3 py-2 text-left text-xs text-m-text hover:border-m-accent hover:text-white"
          >
            {example}
          </button>
        ))}
      </div>
    </div>
  );
}
