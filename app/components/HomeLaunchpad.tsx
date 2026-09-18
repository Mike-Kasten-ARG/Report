"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { PRODUCT_NAME } from "../lib/brand";
import { tenantLabelFromSession } from "../lib/auth/tenantFilter";
import { overlayTenantLeadIn } from "../lib/demo/overlay";
import { useDemoMode } from "../lib/demo/useDemoMode";
import type { HomeTile } from "../lib/nav/home";
import BrandMark from "./BrandMark";

type HomeLaunchpadProps = {
  tiles: HomeTile[];
  username: string;
  tenantName: string;
  canAskMike: boolean;
};

function openAskMike() {
  window.dispatchEvent(new CustomEvent("mcubed:ask-mike", { detail: { question: "" } }));
}

export default function HomeLaunchpad({
  tiles,
  username,
  tenantName,
  canAskMike,
}: HomeLaunchpadProps) {
  const { data } = useSession();
  const { enabled: demoMode } = useDemoMode();
  const brandLeadIn = overlayTenantLeadIn(
    demoMode,
    tenantLabelFromSession(data && data.user) || tenantName
  );

  return (
    <div className="relative mx-auto w-full max-w-6xl">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-8 h-48 overflow-hidden">
        <div className="absolute left-8 top-0 h-40 w-40 rounded-full bg-m-accent/15 blur-3xl" />
        <div className="absolute right-16 top-4 h-32 w-32 rounded-full bg-m-accent-2/20 blur-3xl" />
      </div>

      <header className="relative mb-8 sm:mb-10">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Command center</p>
        <div className="mt-3">
          <BrandMark
            variant="wordmark"
            size="lg"
            alt={PRODUCT_NAME + " logo"}
            className="mb-4"
          />
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              {username ? "Welcome back, " + username : "Welcome back"}
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-m-text-muted">
              {brandLeadIn}
              Choose a destination — only workspaces you can access are shown.
            </p>
          </div>
        </div>
      </header>

      {canAskMike ? (
        <button
          type="button"
          onClick={openAskMike}
          className="group relative mb-6 flex w-full min-h-[4.5rem] items-center gap-4 rounded-2xl border border-m-accent/40 bg-m-card px-5 py-4 text-left transition-colors hover:border-m-accent hover:bg-m-card/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent focus-visible:ring-offset-2 focus-visible:ring-offset-m-dark"
        >
          <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-m-accent text-lg font-semibold text-m-on-accent">
            AI
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold text-white">Ask Mike</span>
            <span className="mt-0.5 block text-sm text-m-text-muted">
              Ask a question across the business in plain English.
            </span>
          </span>
          <span className="hidden text-sm font-medium text-m-accent sm:inline">Open</span>
        </button>
      ) : null}

      {tiles.length === 0 ? (
        <p className="text-sm text-m-text-muted">
          This account does not have access to any main tabs for the selected tenant. Ask a master user
          to grant tab access in User Master.
        </p>
      ) : (
        <nav aria-label="Workspaces" className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
          {tiles.map(function (tile) {
            return (
              <Link
                key={tile.id}
                href={tile.href}
                className="group flex min-h-[9.5rem] flex-col rounded-2xl border border-m-border bg-m-card p-5 transition-colors hover:border-m-accent/70 hover:bg-m-card/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent focus-visible:ring-offset-2 focus-visible:ring-offset-m-dark sm:min-h-[10.5rem] sm:p-6"
              >
                <span className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-m-accent/15 text-2xl">
                  {tile.icon}
                </span>
                <span className="text-lg font-semibold tracking-tight text-white">{tile.name}</span>
                <span className="mt-1.5 text-sm leading-relaxed text-m-text-muted">{tile.blurb}</span>
                <span className="mt-auto pt-4 text-sm font-medium text-m-accent">
                  Open
                  <span className="inline-block transition-transform group-hover:translate-x-0.5"> →</span>
                </span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
