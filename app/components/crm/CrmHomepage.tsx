"use client";

import Link from "next/link";
import { CRM_PRODUCT_NAME } from "../../lib/brand";
import { openAskMike } from "../../lib/askMikeOpen";
import {
  CRM_HOMEPAGE_HERO,
  type CrmHomepageAction,
  type CrmHomepageKpiCard,
  type CrmHomepageTile,
  type CrmHomepageWedge,
} from "../../lib/crm/homepage";
import type { CrmInactivityPayload } from "../../lib/crm/inactivityExceptionsModel";
import { DataTimestamp } from "../DashLoadStates";
import BrandMark from "../BrandMark";
import Icon, { IconWell } from "../icons/Icon";
import CrmManagerExceptionsPanel from "./CrmManagerExceptionsPanel";

type CrmHomepageProps = {
  username: string;
  tenantName: string;
  canAccess: boolean;
  kpiCards: CrmHomepageKpiCard[];
  tiles: CrmHomepageTile[];
  actions: CrmHomepageAction[];
  wedge: CrmHomepageWedge;
  warnings: string[];
  showManagerExceptions?: boolean;
  exceptions?: CrmInactivityPayload | null;
  exceptionsError?: string;
  asOf?: string | null;
};

function launchAskMike(question?: string, predict?: boolean) {
  openAskMike(question || "", predict ? { predict: true } : undefined);
}

export default function CrmHomepage({
  username,
  tenantName,
  canAccess,
  kpiCards,
  tiles,
  actions,
  wedge,
  warnings,
  showManagerExceptions,
  exceptions,
  exceptionsError,
  asOf,
}: CrmHomepageProps) {
  if (!canAccess) {
    return (
      <div className="relative mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Command center</p>
        <BrandMark variant="full" size="lg" alt={CRM_PRODUCT_NAME + " logo"} className="mb-4 mt-3" />
        <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">CRM is not on this tenant</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-m-text-muted">
          Ask Mike CRM stays hidden until this tenant has the CRM product flag. Master access is unchanged.
        </p>
      </div>
    );
  }

  return (
    <div className="relative mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-8 h-56 overflow-hidden">
        <div className="absolute left-6 top-0 h-44 w-44 rounded-full bg-m-accent/20 blur-3xl" />
        <div className="absolute right-10 top-8 h-36 w-36 rounded-full bg-m-accent-2/25 blur-3xl" />
      </div>

      <header className="relative mb-8 sm:mb-10">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Command center</p>
        <div className="mt-3">
          <BrandMark variant="full" size="lg" alt={CRM_PRODUCT_NAME + " logo"} className="mb-4" />
          <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            {username ? "Welcome back, " + username : "Welcome back"}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-m-text-muted">
            {tenantName ? tenantName + ". " : ""}
            {CRM_HOMEPAGE_HERO}
          </p>
          <DataTimestamp
            asOf={asOf || (exceptions && exceptions.asOf)}
            extra="Pipeline KPIs from CRM opportunities, prospects, and quotes"
          />
        </div>
      </header>

      <section
        aria-label="Ask your book"
        className="relative mb-6 overflow-hidden rounded-2xl border border-m-accent/50 bg-gradient-to-r from-m-card via-m-card/90 to-m-dark p-4 shadow-[0_0_28px_rgba(56,189,248,0.12)] sm:p-5"
      >
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-m-accent">{wedge.kicker}</p>
        <h2 className="mt-1 text-lg font-semibold tracking-tight text-white sm:text-xl">{wedge.title}</h2>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-m-text-muted">{wedge.blurb}</p>
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={function () {
              launchAskMike(wedge.ask.question);
            }}
            className="inline-flex min-h-12 items-center justify-between gap-3 rounded-xl border border-m-accent bg-m-accent px-4 py-3 text-left text-m-on-accent hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent focus-visible:ring-offset-2 focus-visible:ring-offset-m-dark"
          >
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{wedge.ask.label}</span>
              <span className="mt-0.5 block text-xs opacity-80">{wedge.ask.hint}</span>
            </span>
            <span className="shrink-0 text-sm font-medium">Ask</span>
          </button>
          <button
            type="button"
            onClick={function () {
              launchAskMike(wedge.predict.question, true);
            }}
            className="inline-flex min-h-12 items-center justify-between gap-3 rounded-xl border border-m-accent/50 bg-m-dark/50 px-4 py-3 text-left text-white hover:border-m-accent hover:bg-m-card focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent focus-visible:ring-offset-2 focus-visible:ring-offset-m-dark"
          >
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{wedge.predict.label}</span>
              <span className="mt-0.5 block text-xs text-m-text-muted">{wedge.predict.hint}</span>
            </span>
            <span className="shrink-0 text-sm font-medium text-m-accent">Predict</span>
          </button>
        </div>
      </section>

      {warnings.length ? (
        <p className="relative mb-5 text-sm text-amber-200" role="status">
          {warnings[0]}
          {warnings.length > 1 ? " +" + (warnings.length - 1) + " more." : ""}
        </p>
      ) : null}

      <section aria-label="CRM KPIs" className="relative mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {kpiCards.map(function (card) {
          return (
            <Link
              key={card.id}
              href={card.href}
              className="rounded-2xl border border-m-accent/35 bg-m-card/90 p-4 shadow-[0_0_24px_rgba(56,189,248,0.08)] transition-colors hover:border-m-accent hover:bg-m-card focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent focus-visible:ring-offset-2 focus-visible:ring-offset-m-dark"
            >
              <p className="text-[11px] font-medium uppercase tracking-wider text-commentary">{card.title}</p>
              <p
                className={
                  "mt-1.5 break-words font-semibold tracking-tight " +
                  (card.id === "pipeline"
                    ? "text-2xl text-kpi-primary sm:text-3xl"
                    : "text-xl text-kpi-secondary sm:text-2xl")
                }
              >
                {card.value}
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-commentary">{card.subtitle}</p>
            </Link>
          );
        })}
      </section>

      {showManagerExceptions ? (
        <div className="relative mb-6">
          <CrmManagerExceptionsPanel data={exceptions} error={exceptionsError} />
        </div>
      ) : null}

      <div className="relative mb-6 flex flex-wrap gap-2" aria-label="Next actions">
        {actions.map(function (action) {
          if (action.askMike) {
            const predict = !!action.predict;
            return (
              <button
                key={action.id}
                type="button"
                onClick={function () {
                  launchAskMike(action.question, predict);
                }}
                className={
                  predict
                    ? "inline-flex min-h-10 items-center rounded-full border border-m-accent/40 bg-m-dark/60 px-3.5 text-sm font-medium text-white hover:border-m-accent hover:bg-m-card"
                    : "inline-flex min-h-10 items-center rounded-full border border-m-accent bg-m-accent px-3.5 text-sm font-semibold text-m-on-accent hover:opacity-90"
                }
              >
                {action.label}
              </button>
            );
          }
          return (
            <Link
              key={action.id}
              href={action.href || "/crm"}
              className="inline-flex min-h-10 items-center rounded-full border border-m-accent/40 bg-m-dark/60 px-3.5 text-sm font-medium text-white hover:border-m-accent hover:bg-m-card"
            >
              {action.label}
            </Link>
          );
        })}
      </div>

      <nav aria-label="CRM modules" className="relative grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
        {tiles.map(function (tile) {
          const body = (
            <>
              <IconWell name={tile.icon} size={24} className="mb-4" />
              <span className="flex items-start justify-between gap-3">
                <span className="text-lg font-semibold tracking-tight text-white">{tile.name}</span>
                {tile.metric ? (
                  <span className="shrink-0 text-right">
                    <span className="block text-lg font-semibold tabular-nums text-m-accent">{tile.metric}</span>
                    {tile.metricLabel ? (
                      <span className="block text-[11px] uppercase tracking-wide text-m-text-muted">
                        {tile.metricLabel}
                      </span>
                    ) : null}
                  </span>
                ) : null}
              </span>
              <span className="mt-1.5 text-sm leading-relaxed text-m-text-muted">{tile.blurb}</span>
              <span className="mt-auto inline-flex items-center gap-0.5 pt-4 text-sm font-medium text-drill">
                {tile.askMike ? "Ask" : "Open"}
                <Icon name="chevron-right" size={16} className="transition-transform group-hover:translate-x-0.5" />
              </span>
            </>
          );

          if (tile.askMike) {
            return (
              <button
                key={tile.id}
                type="button"
                onClick={function () {
                  launchAskMike("");
                }}
                className="group flex min-h-[9.5rem] flex-col rounded-2xl border border-m-accent/40 bg-m-card p-5 text-left transition-colors hover:border-m-accent hover:bg-m-card/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent focus-visible:ring-offset-2 focus-visible:ring-offset-m-dark sm:min-h-[10.5rem] sm:p-6"
              >
                {body}
              </button>
            );
          }

          return (
            <Link
              key={tile.id}
              href={tile.href}
              className="group flex min-h-[9.5rem] flex-col rounded-2xl border border-m-border bg-m-card p-5 transition-colors hover:border-m-accent/70 hover:bg-m-card/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent focus-visible:ring-offset-2 focus-visible:ring-offset-m-dark sm:min-h-[10.5rem] sm:p-6"
            >
              {body}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
