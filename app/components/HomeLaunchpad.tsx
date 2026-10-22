"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { SUITE_NAME } from "../lib/brand";
import { tenantLabelFromSession } from "../lib/auth/tenantFilter";
import { overlayTenantLeadIn } from "../lib/demo/overlay";
import { useDemoMode } from "../lib/demo/useDemoMode";
import { homeGroups, type HomeTile } from "../lib/nav/home";
import { COPY } from "../lib/copy/format";
import BrandMark from "./BrandMark";
import Icon, { IconWell } from "./icons/Icon";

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
        <div className="flex items-center gap-4">
          <BrandMark
            variant="sidebar"
            size="xl"
            alt={SUITE_NAME + " logo"}
          />
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">{COPY.commandCenter}</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight text-white sm:text-3xl">{SUITE_NAME}</p>
          </div>
        </div>
        <div className="mt-5 min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
            {username ? "Welcome back, " + username : "Welcome back"}
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-m-text-muted">
            {brandLeadIn}
            Choose a destination — only workspaces you can access are shown.
          </p>
        </div>
      </header>

      {canAskMike ? (
        <button
          type="button"
          onClick={openAskMike}
          className="group relative mb-6 flex w-full min-h-[4.5rem] items-center gap-4 rounded-2xl border border-m-accent/40 bg-m-card px-5 py-4 text-left transition-colors hover:border-m-accent hover:bg-m-card/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent focus-visible:ring-offset-2 focus-visible:ring-offset-m-dark"
        >
          <IconWell name="sparkles" size={24} className="h-12 w-12 bg-m-accent text-m-on-accent" />
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold text-white">Ask Mike</span>
            <span className="mt-0.5 block text-sm text-m-text-muted">
              Ask a question across the business in plain English.
            </span>
          </span>
          <span className="hidden items-center gap-0.5 text-sm font-medium text-drill sm:inline-flex">
            {COPY.view}
            <Icon name="chevron-right" size={16} />
          </span>
        </button>
      ) : null}

      {tiles.length === 0 ? (
        <p className="text-sm text-commentary">{COPY.emptyHome}</p>
      ) : (
        <div className="space-y-8">
          {homeGroups(tiles).map(function (group) {
            return (
              <section key={group.id} aria-labelledby={"home-group-" + group.id}>
                <h2
                  id={"home-group-" + group.id}
                  className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-m-text-muted"
                >
                  {group.name}
                </h2>
                <nav aria-label={group.name} className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
                  {group.tiles.map(function (tile) {
                    return (
                      <Link
                        key={tile.id}
                        href={tile.href}
                        className="group flex min-h-[9.5rem] flex-col rounded-2xl border border-m-border bg-m-card p-5 transition-colors hover:border-m-accent/70 hover:bg-m-card/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent focus-visible:ring-offset-2 focus-visible:ring-offset-m-dark sm:min-h-[10.5rem] sm:p-6"
                      >
                        <IconWell name={tile.icon} size={24} className="mb-4" />
                        <span className="text-lg font-semibold tracking-tight text-white">{tile.name}</span>
                        <span className="mt-1.5 text-sm leading-relaxed text-m-text-muted">{tile.blurb}</span>
                        <span className="mt-auto inline-flex items-center gap-0.5 pt-4 text-sm font-medium text-drill">
                          {COPY.view}
                          <Icon name="chevron-right" size={16} className="transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </Link>
                    );
                  })}
                </nav>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
