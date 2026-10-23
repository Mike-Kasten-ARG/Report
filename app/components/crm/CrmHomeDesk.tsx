import type { ReactNode } from "react";
import Link from "next/link";
import type { CrmBookScope } from "../../lib/auth/crmRoles";
import type { CrmHomeDeal, CrmHomeStageMix, CrmSalesHome } from "../../lib/crm/home";
import { CRM_ACCOUNTS_HREF, CRM_ACTIVITY_HREF, CRM_CONTACTS_HREF, CRM_HOME_HREF, CRM_OPPORTUNITIES_HREF } from "../../lib/crm/nav";
import { CRM_QUOTES_HREF } from "../../lib/crm/opportunityRoutes";
import { appendOwnerParam } from "../../lib/crm/ownerFilters";
import CrmOwnerFilterChips from "./CrmOwnerFilterChips";

const ACTIONS = [
  { href: CRM_OPPORTUNITIES_HREF, label: "Open pipeline", primary: true },
  { href: CRM_ACCOUNTS_HREF, label: "Accounts", primary: false },
  { href: CRM_CONTACTS_HREF, label: "Contacts", primary: false },
  { href: CRM_ACTIVITY_HREF, label: "Log a note", primary: false },
];

function Stat({
  label,
  value,
  detail,
  alert,
}: {
  label: string;
  value: string;
  detail: string;
  alert?: boolean;
}) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-m-text-muted">{label}</p>
      <p
        className={`mt-1 break-words text-2xl font-semibold tabular-nums tracking-tight sm:text-3xl ${
          alert ? "text-red-200" : "text-white"
        }`}
      >
        {value}
      </p>
      <p className="mt-1 text-xs leading-relaxed text-m-text-muted">{detail}</p>
    </div>
  );
}

function StageBar({ mix }: { mix: CrmHomeStageMix[] }) {
  const lead = mix[0];
  const quote = mix[1];
  const empty = (!lead || lead.share === 0) && (!quote || quote.share === 0);
  return (
    <div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-m-dark" aria-hidden="true">
        {empty ? null : (
          <>
            <div className="h-full bg-m-accent-2" style={{ width: (lead ? lead.share : 0) + "%" }} />
            <div className="h-full bg-m-accent" style={{ width: (quote ? quote.share : 0) + "%" }} />
          </>
        )}
      </div>
      <ul className="mt-4 space-y-3">
        {mix.map(function (row) {
          const quoteStage = row.stage === "Quote";
          return (
            <li key={row.stage} className="flex items-center justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${quoteStage ? "bg-m-accent" : "bg-m-accent-2"}`}
                  aria-hidden="true"
                />
                <span className="text-white">{row.stage}</span>
                <span className="text-m-text-muted">{row.share}%</span>
              </span>
              <span className="shrink-0 tabular-nums text-m-text-muted">
                {row.count} · {row.amountLabel}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function DealRow({ deal }: { deal: CrmHomeDeal }) {
  const overdue = deal.tone === "overdue";
  const soon = deal.tone === "soon";
  return (
    <li>
      <Link
        href={deal.href}
        className={`flex min-h-11 items-center gap-3 rounded-xl border-l-2 px-3 py-2.5 transition-colors hover:bg-m-dark/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent ${
          overdue ? "border-l-red-400" : soon ? "border-l-m-accent" : "border-l-transparent"
        }`}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-white">{deal.name}</span>
          <span className="mt-0.5 block truncate text-xs text-m-text-muted">
            {deal.accountName}
            <span aria-hidden="true"> · </span>
            {deal.stage}
            <span aria-hidden="true"> · </span>
            <span className={overdue ? "text-red-200" : soon ? "text-m-accent" : ""}>{deal.whenLabel}</span>
          </span>
        </span>
        <span className="shrink-0 text-sm font-semibold tabular-nums text-white">{deal.amountLabel}</span>
      </Link>
    </li>
  );
}

function homeHref(owner: string): string {
  const params = new URLSearchParams();
  appendOwnerParam(params, owner);
  const qs = params.toString();
  return qs ? CRM_HOME_HREF + "?" + qs : CRM_HOME_HREF;
}

export default function CrmHomeDesk({
  model,
  children,
  owner,
  scope,
}: {
  model: CrmSalesHome;
  children?: ReactNode;
  owner?: string;
  scope?: CrmBookScope | null;
}) {
  const moreDeals = model.openDealCount > model.deals.length;
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <header className="relative overflow-hidden rounded-3xl border border-m-border bg-m-card px-5 py-6 sm:px-8 sm:py-8">
        <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-m-accent/25 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 left-1/4 h-48 w-48 rounded-full bg-m-accent-2/40 blur-3xl" />
        <div className="relative">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">{model.dateLabel}</p>
            {model.tenantName ? (
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-m-text-muted">{model.tenantName}</p>
            ) : null}
          </div>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">{model.greeting}</h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-m-text-muted sm:text-base">{model.summary}</p>

          <CrmOwnerFilterChips
            scope={scope}
            owner={owner || ""}
            hrefFor={function (chip) {
              return homeHref(chip.key);
            }}
          />

          <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-6 border-t border-white/10 pt-6 sm:grid-cols-3 lg:grid-cols-5">
            <Stat label="Open pipeline" value={model.openAmountLabel} detail={model.openCountLabel} />
            <Stat
              label="Weighted"
              value={model.weightedAmountLabel}
              detail="Likely close value"
            />
            <Stat label={"Won in " + model.monthLabel} value={model.wonAmountLabel} detail={model.wonCountLabel} />
            <Stat
              label="Past due"
              value={String(model.pastDueCount)}
              detail={model.pastDueCount > 0 ? "Close date already passed." : "Nothing slipped."}
              alert={model.pastDueCount > 0}
            />
            <Stat
              label="Quotes"
              value={model.quotesConvertedLabel + " / " + model.quotesTotalLabel}
              detail="Converted / total warehouse quotes"
            />
          </div>

          <div className="mt-6 flex flex-wrap gap-2">
            {ACTIONS.map(function (action) {
              return (
                <Link
                  key={action.href}
                  href={action.href}
                  className={action.primary ? "ui-btn-primary px-4" : "ui-btn px-4"}
                >
                  {action.label}
                </Link>
              );
            })}
            {children}
          </div>
        </div>
      </header>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-5">
        <section className="ui-card p-4 sm:p-5 lg:col-span-3" aria-labelledby="crm-home-book">
          <div className="flex items-end justify-between gap-3 px-1">
            <div>
              <h2 id="crm-home-book" className="text-lg font-semibold tracking-tight text-white">
                Your book
              </h2>
              <p className="mt-1 text-sm text-m-text-muted">Open deals, with anything past due at the top.</p>
            </div>
            <Link href={CRM_OPPORTUNITIES_HREF} className="shrink-0 text-sm font-medium text-m-accent hover:underline">
              Pipeline
            </Link>
          </div>
          {model.deals.length === 0 ? (
            <div className="ui-empty mt-4">
              No open deals.{" "}
              <Link href={CRM_OPPORTUNITIES_HREF} className="font-medium text-m-accent hover:underline">
                Add an opportunity
              </Link>{" "}
              when a conversation turns into a deal.
            </div>
          ) : (
            <ul className="mt-3">
              {model.deals.map(function (deal) {
                return <DealRow key={deal.id} deal={deal} />;
              })}
            </ul>
          )}
          {moreDeals ? (
            <p className="mt-3 px-1 text-sm text-m-text-muted">
              <Link href={CRM_OPPORTUNITIES_HREF} className="font-medium text-m-accent hover:underline">
                View all {model.openDealCount} open deals
              </Link>
            </p>
          ) : null}
        </section>

        <div className="flex flex-col gap-4 lg:col-span-2">
          <section className="ui-card p-4 sm:p-5" aria-labelledby="crm-home-mix">
            <div className="flex items-end justify-between gap-3">
              <h2 id="crm-home-mix" className="text-lg font-semibold tracking-tight text-white">
                Pipeline mix
              </h2>
              <Link href={CRM_QUOTES_HREF} className="shrink-0 text-sm font-medium text-m-accent hover:underline">
                Quotes
              </Link>
            </div>
            <p className="mt-1 text-sm text-m-text-muted">Open dollars by stage.</p>
            <div className="mt-4">
              <StageBar mix={model.stageMix} />
            </div>
          </section>

          <section className="ui-card p-4 sm:p-5" aria-labelledby="crm-home-touches">
            <div className="flex items-end justify-between gap-3">
              <h2 id="crm-home-touches" className="text-lg font-semibold tracking-tight text-white">
                Latest touches
              </h2>
              <Link href={CRM_ACTIVITY_HREF} className="shrink-0 text-sm font-medium text-m-accent hover:underline">
                Activity
              </Link>
            </div>
            {model.touches == null ? (
              <p className="mt-4 text-sm leading-relaxed text-m-text-muted">Recent activity could not be loaded.</p>
            ) : model.touches.length === 0 ? (
              <p className="mt-4 text-sm leading-relaxed text-m-text-muted">
                No calls, notes, or meetings yet.{" "}
                <Link href={CRM_ACTIVITY_HREF} className="font-medium text-m-accent hover:underline">
                  Log the next one
                </Link>
                .
              </p>
            ) : (
              <ul className="mt-3 space-y-1">
                {model.touches.map(function (touch) {
                  return (
                    <li key={touch.id}>
                      <Link
                        href={touch.href}
                        className="flex min-h-11 items-start gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-m-dark/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent"
                      >
                        <span className="mt-0.5 inline-flex shrink-0 rounded-md bg-m-dark px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-m-accent">
                          {touch.typeLabel}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm text-white">{touch.title}</span>
                          {touch.meta ? <span className="mt-0.5 block truncate text-xs text-m-text-muted">{touch.meta}</span> : null}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
