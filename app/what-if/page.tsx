"use client";

import Link from "next/link";
import { useInvoiceQuery } from "../lib/useInvoiceQuery";
import { WHAT_IF_CATEGORIES } from "../lib/whatIf/promptCatalog";

export default function WhatIfPage() {
  const { hrefSuffix } = useInvoiceQuery();

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-2 text-2xl font-bold text-white">What If?</h1>
      <p className="mb-6 text-sm text-m-text">
        Pick a workspace. Invoice, Open Orders, and Returns each have their own prompts. Inventory, Purchasing, and
        later categories join this list the same way.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {WHAT_IF_CATEGORIES.map(function (category) {
          return (
            <Link
              key={category.id}
              href={category.path + hrefSuffix}
              className="rounded-lg border border-m-border bg-m-card p-4 hover:border-m-accent"
            >
              <h2 className="text-lg font-semibold text-white">{category.name}</h2>
              <p className="mt-1 text-sm text-m-text">{category.blurb}</p>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
