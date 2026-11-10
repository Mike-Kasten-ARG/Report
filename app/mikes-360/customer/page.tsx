"use client";
// @ts-nocheck

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import AskMikeSummary from "../../components/AskMikeSummary";
import ChartContainer from "../../components/ChartContainer";
import Customer360Picker from "../../components/mikes360/Customer360Picker";
import KPICard from "../../components/KPICard";
import { compactMoney } from "../../components/OpenOrderControls";
import { ScorecardDigIn } from "../../components/ScorecardDigInDrawer";
import CustomerVarianceSection from "../../components/mikes360/CustomerVarianceSection";
import {
  KpiLink,
  MiniTable,
  Mikes360Error,
  Mikes360Header,
  Mikes360PickOneTenant,
  Mikes360Identity,
  Mikes360Loading,
  Mikes360Retry,
  Mikes360SliceGate,
  Mikes360Trust,
  SliceError,
  money,
  trendText,
} from "../../components/mikes360/shell";
import { ASK_MIKE_TAB_ID, canAccessTab } from "../../lib/nav/tabs";
import { useTenantContextReady } from "../../lib/useTenantScope";
import { customer360VarianceApiHref } from "../../lib/mikes360/customerVariance";
import { scorecardDriverPeriod, sidebarScopeLabel } from "../../lib/mikes360/customer360Period";
import { presentCustomerScorecard, presentCustomerSales, scorecardLoadFromPayload, salesLoadFromPayload } from "../../lib/mikes360/scorecardLoadState";
import { use360Load, withSkipNarrative } from "../../lib/mikes360/use360Load";
import { growthPctFromSpans } from "../../lib/growthPct";
import { querySuffix } from "../../lib/auth/tenantFilter";
import { buildCustomerDigIn, emptyDigIn } from "../../lib/scorecardDigIn";
import { isPickOneTenantError, PICK_ONE_TENANT } from "../../lib/tenantScopeConstants";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function sidebarLine(query: { year?: string; month?: string; salesman?: string; branch?: string }) {
  return (
    "Sidebar · " +
    sidebarScopeLabel(query.year, query.month) +
    (query.salesman ? " · " + query.salesman : " · All salesmen") +
    (query.branch ? " · branch " + query.branch : " · All branches")
  );
}

function SectionLabel({ title, period }: { title: string; period?: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-3">
      <h2 className="text-sm font-medium text-m-text-muted uppercase tracking-wide">{title}</h2>
      {period ? <p className="text-xs text-m-text-muted">{period}</p> : null}
    </div>
  );
}

export default function Customer360Page() {
  const query = useInvoiceQuery();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { data: session } = useSession();
  const canAskMike = canAccessTab(
    {
      isMaster: !!(session && session.user && session.user.isMaster),
      allowedTabs: session && session.user ? session.user.allowedTabs : null,
    },
    ASK_MIKE_TAB_ID
  );
  const customer = searchParams.get("customer") || "";
  const [changingCustomer, setChangingCustomer] = useState(false);

  const setCustomer = useCallback(
    function (cust: string) {
      const params = new URLSearchParams(searchParams.toString());
      if (!cust) params.delete("customer");
      else params.set("customer", cust);
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  const chooseCustomer = useCallback(
    function (cust: string) {
      setChangingCustomer(false);
      setCustomer(cust);
    },
    [setCustomer]
  );

  const suffix = useMemo(
    function () {
      if (!customer) return "";
      const params = new URLSearchParams();
      if (query.year) params.set("year", query.year);
      if (query.month) params.set("month", query.month);
      if (query.salesman) params.set("salesman", query.salesman);
      if (query.branch) params.set("branch", query.branch);
      params.set("customer", customer);
      return withSkipNarrative(querySuffix(params, query.tenantId));
    },
    [query.year, query.month, query.salesman, query.branch, query.tenantId, customer]
  );
  const tenantReady = useTenantContextReady();
  const { data, loading, error, filling, fromCache, cachedAt, fetchedAt, retry } = use360Load(
    customer ? "/api/mikes-360/customer" + suffix : ""
  );

  const identity = data && data.identity;
  const scorecardView = presentCustomerScorecard({
    status: customer && loading && !(data && data.identity) ? "loading" : scorecardLoadFromPayload(data),
    score: data && data.scorecard && data.scorecard.selected && data.scorecard.selected.score != null ? Number(data.scorecard.selected.score) : null,
    error: data && data.scorecardError,
  });
  const salesView = presentCustomerSales({
    status: customer && loading && !(data && data.salesLoad) ? "loading" : salesLoadFromPayload(data),
    ytd: data && data.sales ? data.sales.ytd : null,
    lytd: data && data.sales ? data.sales.lytd : null,
  });
  const sales = data && data.sales;
  const growthShown = growthPctFromSpans(sales && sales.ytd, sales && sales.lytd);
  const growthTrend = growthShown != null ? growthShown : sales && sales.growthPct;
  const hrefs = (data && data.hrefs) || {};
  const ar = data && data.ar && data.ar.data;
  const orders = data && data.orders && data.orders.data;
  const invoices = data && data.invoices && data.invoices.data;
  const quotes = data && data.quotes && data.quotes.data;
  const selected = data && data.scorecard && data.scorecard.selected;
  const filters = { year: query.year, month: query.month, salesman: query.salesman, branch: query.branch };
  const digIn =
    (data && data.digIn) ||
    (data && data.scorecard ? buildCustomerDigIn(data.scorecard, filters) : null) ||
    emptyDigIn("Customer", filters);
  const compare = [
    {
      name: "Sales",
      thisSpan: salesView.status === "ready" ? salesView.ytd : null,
      priorSpan: salesView.status === "ready" ? salesView.lytd : null,
    },
  ];

  if (!tenantReady) {
    return (
      <div>
        <Mikes360Header
          title="Customer 360"
          blurb="Invoices, receivables, open orders, quotes, and the scorecard for one account."
          filterLine={sidebarLine(query)}
        />
        <Mikes360Loading />
      </div>
    );
  }

  if (!query.tenantId) {
    return (
      <div>
        <Mikes360Header
          title="Customer 360"
          blurb="Invoices, receivables, open orders, quotes, and the scorecard for one account."
          filterLine={sidebarLine(query)}
        />
        <Mikes360PickOneTenant />
      </div>
    );
  }

  return (
    <div>
      <Mikes360Header
        title="Customer 360"
        blurb="Invoices, receivables, open orders, quotes, and the scorecard for one account."
        filterLine={sidebarLine(query)}
        action={identity && scorecardView.status === "scored" ? <ScorecardDigIn model={digIn} /> : null}
      />

      {customer && !changingCustomer ? (
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="min-w-0 truncate text-xl font-semibold text-white">
            {identity && identity.name ? identity.name : "Customer #" + customer}
          </h2>
          <button type="button" className="ui-btn-secondary shrink-0" onClick={function () { setChangingCustomer(true); }}>
            Change customer
          </button>
        </div>
      ) : (
        <div className="mb-6">
          <Customer360Picker
            value={customer || (identity && identity.cust) || ""}
            tenantId={query.tenantId || ""}
            year={query.year || "all"}
            month={query.month || "all"}
            salesman={query.salesman || "all"}
            branch={query.branch || "all"}
            onChange={chooseCustomer}
          />
        </div>
      )}

      <Mikes360Trust
        asOf={data && (data.asOf || (data.windows && data.windows.asOf))}
        cachedAt={cachedAt}
        fetchedAt={fetchedAt}
        fromCache={fromCache}
        loading={loading && !data}
        filling={filling}
      />
      {error ? <Mikes360Error title="Customer 360" error={error} /> : null}
      {loading && !identity ? <Mikes360Loading /> : null}
      {!customer && !loading ? (
        <p className="text-m-text-muted">Search a customer # or name to open the 360.</p>
      ) : identity ? (
        <>
          <AskMikeSummary
            name={identity.name}
            letter={scorecardView.status === "scored" || scorecardView.status === "unscored" ? identity.letter : ""}
            score={scorecardView.showUnscored || scorecardView.status === "error" || scorecardView.status === "loading" ? null : scorecardView.score}
            scoreHref={hrefs.scorecard || "/executive-scorecards/customer"}
            brief={data && data.mikeBrief}
            sources={(data && data.sources) || []}
            mikeSource={data && data.mikeSource}
            canAskMike={canAskMike}
          />

          <Mikes360Identity
            title={identity.name}
            subtitle={
              "Customer # " +
              identity.cust +
              (identity.branch ? " · Branch " + identity.branch : "") +
              (identity.salesman ? " · " + identity.salesman : "")
            }
            note={scorecardView.status === "scored" || scorecardView.status === "unscored" ? identity.letterLabel || undefined : undefined}
            links={[
              { href: hrefs.invoices, label: "Invoices" },
              { href: hrefs.ar, label: "Open AR" },
              { href: hrefs.orders, label: "Open orders" },
              { href: hrefs.quotes, label: "Quotes" },
              { href: hrefs.scorecard, label: "Scorecard" },
            ]}
          />

          <SectionLabel
            title="Sales & GP"
            period={(sales && sales.currentLabel) || "YTD"}
          />
          {salesView.status === "error" || scorecardView.status === "error" ? (
            <div className="mb-6">
              <Mikes360Retry
                label="scorecard"
                error={(data && (data.scorecardError || data.salesError)) || error}
                onRetry={retry}
              />
            </div>
          ) : null}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <KpiLink href={hrefs.invoices || "/invoice-dash/drilldown"}>
              <KPICard
                title={(sales && sales.salesTitle) || "YTD sales"}
                value={salesView.status === "loading" ? "Loading" : salesView.status === "error" ? "—" : money(salesView.ytd)}
                subtitlePending={salesView.status === "loading"}
                trend={salesView.status === "ready" ? trendText(growthTrend, sales && sales.vsLabel ? sales.vsLabel : "LYTD") : undefined}
                trendUp={growthTrend == null || growthTrend >= 0}
                subtitle={
                  salesView.status === "error"
                    ? isPickOneTenantError(error)
                      ? PICK_ONE_TENANT
                      : "Couldn't load — Retry"
                    : salesView.status === "loading"
                      ? "Loading YTD"
                    : sales && sales.invoices != null
                      ? sales.invoices + " invoices" + (sales.currentLabel ? " · " + sales.currentLabel : "")
                      : sales && sales.currentLabel
                        ? sales.currentLabel
                        : "From customer scorecard"
                }
              />
            </KpiLink>
            <KpiLink href={hrefs.lytdInvoices || hrefs.invoices || "/invoice-dash/drilldown"}>
              <KPICard
                title={(sales && sales.priorSalesTitle) || "LYTD sales"}
                value={salesView.status === "loading" ? "Loading" : salesView.status === "error" ? "—" : money(salesView.lytd)}
                subtitlePending={salesView.status === "loading"}
                subtitle={
                  salesView.status === "error"
                    ? "Couldn't load — Retry"
                    : salesView.status === "loading"
                      ? "Loading LYTD"
                    : sales && sales.lytdInvoices != null
                      ? sales.lytdInvoices + " invoices" + (sales.priorLabel ? " · " + sales.priorLabel : "")
                      : sales && sales.priorLabel
                        ? sales.priorLabel
                        : sales && sales.vsLabel
                          ? "Same span " + sales.vsLabel
                          : "Last year to date"
                }
              />
            </KpiLink>
            <KpiLink href={hrefs.invoices || "/invoice-dash/drilldown"}>
              <KPICard
                title={(sales && sales.gpTitle) || "YTD GP"}
                value={salesView.status === "loading" ? "Loading" : salesView.status === "error" ? "—" : money(sales && sales.gp)}
                subtitlePending={salesView.status === "loading"}
                subtitle={
                  salesView.status === "error"
                    ? "Couldn't load — Retry"
                    : sales && sales.gpPct != null
                      ? sales.gpPct.toFixed(1) + "% of " + ((sales.currentKind || "YTD") + " sales")
                      : "Gross profit $"
                }
              />
            </KpiLink>
            <KpiLink href={hrefs.scorecard || "/executive-scorecards/customer"}>
              <KPICard
                title="Scorecard"
                value={
                  scorecardView.status === "loading"
                    ? "Loading"
                    : scorecardView.status === "error"
                      ? "—"
                      : scorecardView.status === "scored"
                        ? Number(scorecardView.score).toFixed(1)
                        : "—"
                }
                subtitlePending={scorecardView.status === "loading"}
                subtitle={
                  scorecardView.status === "error"
                    ? "Couldn't load — Retry"
                    : scorecardView.status === "loading"
                      ? "Loading peer book"
                      : scorecardView.status === "unscored"
                        ? scorecardView.label
                        : selected && selected.rank != null
                          ? "Rank " + selected.rank + (data.scorecard && data.scorecard.peers ? " of " + data.scorecard.peers : "")
                          : data.scorecard && data.scorecard.peers
                            ? "— of " + data.scorecard.peers
                            : "Peer rank"
                }
              />
            </KpiLink>
          </div>

          <CustomerVarianceSection
            enabled={!loading && !fromCache}
            onRetryCore={retry}
            apiHref={customer360VarianceApiHref(identity.cust || customer)}
            filters={{
              year: query.year,
              month: query.month,
              salesman: query.salesman,
              branch: query.branch,
              tenant: query.tenantId,
            }}
          />

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-8">
            <ChartContainer
              title={
                ((sales && sales.currentKind) || "YTD") + " vs " + ((sales && sales.vsLabel) || "LYTD")
              }
            >
              <p className="text-[10px] text-m-text-muted mb-2">
                {sales && sales.currentLabel
                  ? sales.currentLabel + (sales.priorLabel ? " vs " + sales.priorLabel : "")
                  : "This span versus the same dates last year."}
              </p>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={compare} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                    <XAxis dataKey="name" tick={TICK} />
                    <YAxis tick={TICK} tickFormatter={function (v) { return compactMoney(Number(v)); }} />
                    <Tooltip formatter={function (v) { return compactMoney(Number(v || 0)); }} />
                    <Legend />
                    <Bar dataKey="thisSpan" name="This span" fill="#c2185b" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="priorSpan" name="Prior span" fill="#6d2b78" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartContainer>
            <Mikes360SliceGate ready={!!(ar && ar.aging)} filling={filling} kind="chart">
              <ChartContainer title="Open AR aging">
                <p className="text-[10px] text-m-text-muted mb-2">Current open position · balance by days-open from AR Open invoices.</p>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={(ar && ar.aging) || []} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                      <XAxis dataKey="label" tick={TICK} />
                      <YAxis tick={TICK} tickFormatter={function (v) { return compactMoney(Number(v)); }} />
                      <Tooltip formatter={function (v) { return compactMoney(Number(v || 0)); }} />
                      <Bar dataKey="value" name="Balance" fill="#c2185b" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <SliceError label="AR" error={data && data.ar && data.ar.error} />
              </ChartContainer>
            </Mikes360SliceGate>
          </div>

          <SectionLabel title="Open AR, orders, and quotes" period="Current open balances" />
          <Mikes360SliceGate ready={!!ar} filling={filling} kind="kpis">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            <KpiLink href={hrefs.ar || "/ar-ap-dash/open"}>
              <KPICard title="Open AR" value={money(ar && ar.kpis && ar.kpis.balance)} subtitle={ar && ar.kpis ? ar.kpis.invoices + " invoices" : "Current receivables"} />
            </KpiLink>
            <KpiLink href={hrefs.arOverdue || "/ar-ap-dash/open"}>
              <KPICard
                title="Overdue"
                value={money(ar && ar.kpis && ar.kpis.overdueAmt)}
                subtitle={ar && ar.kpis && ar.kpis.overduePct != null ? ar.kpis.overduePct.toFixed(0) + "% of open AR" : "Past due"}
              />
            </KpiLink>
            <KpiLink href={hrefs.orders || "/open-order-dash/orders"}>
              <KPICard
                title="Open orders"
                value={money(orders && orders.kpis && orders.kpis.sales)}
                subtitle={orders && orders.kpis ? orders.kpis.orders + " orders" : "Open sales orders"}
              />
            </KpiLink>
            <KpiLink href={hrefs.quotes || "/open-order-dash/quotes"}>
              <KPICard
                title="Quotes outstanding"
                value={money(quotes && quotes.kpis && quotes.kpis.openQuoted)}
                subtitle={
                  quotes && quotes.kpis
                    ? Number(quotes.kpis.openQuotes || 0) + " open quotes"
                    : "Open quotes"
                }
              />
            </KpiLink>
          </div>
          </Mikes360SliceGate>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-8">
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-medium text-m-text-muted">Recent invoices</h3>
                  <p className="text-[11px] text-m-text-muted">{(sales && sales.currentLabel) || "YTD"}</p>
                </div>
                <Link href={hrefs.invoices || "#"} className="text-[11px] text-m-accent">
                  Open invoice raw data →
                </Link>
              </div>
              <MiniTable
                empty="No invoices in this filter."
                columns={[
                  { key: "invoiceNum", label: "Invoice #" },
                  { key: "invDate", label: "Date", format: "date" },
                  { key: "salesman", label: "Salesman" },
                  { key: "mdseAmt", label: "Merchandise amount", format: "money" },
                  { key: "gp", label: "GP $", format: "money" },
                ]}
                rows={(invoices && invoices.recent) || []}
                filling={filling}
              />
              <SliceError label="Invoices" error={data && data.invoices && data.invoices.error} />
            </div>
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-medium text-m-text-muted">Open orders</h3>
                  <p className="text-[11px] text-m-text-muted">Open now</p>
                </div>
                <Link href={hrefs.orders || "#"} className="text-[11px] text-m-accent">
                  Open orders dash →
                </Link>
              </div>
              <MiniTable
                empty="No open orders for this customer."
                columns={[
                  { key: "orderNum", label: "Order #" },
                  { key: "ordDate", label: "Date", format: "date" },
                  { key: "status", label: "Status" },
                  { key: "age", label: "Age" },
                  { key: "openMdse", label: "Open $", format: "money" },
                ]}
                rows={(orders && orders.recent) || []}
                filling={filling}
              />
              <SliceError label="Orders" error={data && data.orders && data.orders.error} />
            </div>
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-medium text-m-text-muted">Quotes outstanding</h3>
                  <p className="text-[11px] text-m-text-muted">Open now</p>
                </div>
                <Link href={hrefs.quotes || "#"} className="text-[11px] text-m-accent">
                  Quotes dash →
                </Link>
              </div>
              <MiniTable
                empty="No open quotes for this customer."
                columns={[
                  { key: "quoteNum", label: "Quote #" },
                  { key: "quoteDate", label: "Date", format: "date" },
                  { key: "status", label: "Status" },
                  { key: "daysLeft", label: "Days left" },
                  { key: "quoted", label: "Quoted $", format: "money" },
                ]}
                rows={(quotes && quotes.recent) || []}
                filling={filling}
              />
              {quotes && quotes.truncated ? (
                <p className="text-[11px] text-m-text-muted mt-2">
                  Showing {((quotes.recent && quotes.recent.length) || 0).toLocaleString("en-US")} of{" "}
                  {Number(quotes.matching || 0).toLocaleString("en-US")}
                </p>
              ) : null}
              <SliceError label="Quotes" error={data && data.quotes && data.quotes.error} />
            </div>
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-medium text-m-text-muted">Scorecard drivers</h3>
                  <p className="text-[11px] text-m-text-muted">
                    {scorecardDriverPeriod(
                      query.year,
                      query.month,
                      sales && sales.currentLabel
                        ? sales.currentLabel + (sales.priorLabel ? " vs " + sales.priorLabel : "")
                        : null
                    )}
                  </p>
                </div>
                <Link href={hrefs.scorecard || "#"} className="text-[11px] text-m-accent">
                  Full scorecard →
                </Link>
              </div>
              {digIn && (digIn.driversHurt.length || digIn.driversHelp.length) ? (
                <div className="space-y-3">
                  {digIn.driversHurt.slice(0, 2).map(function (row: any) {
                    return (
                      <div key={row.id} className="rounded border border-m-border bg-m-dark/50 p-3">
                        <p className="text-sm text-white font-medium">{row.name}</p>
                        <p className="text-xs text-m-text-muted mt-0.5">{row.detail}</p>
                        <p className="text-[11px] text-red-400 mt-1">Dragging the mix</p>
                      </div>
                    );
                  })}
                  {digIn.driversHelp.slice(0, 2).map(function (row: any) {
                    return (
                      <div key={row.id} className="rounded border border-m-border bg-m-dark/50 p-3">
                        <p className="text-sm text-white font-medium">{row.name}</p>
                        <p className="text-xs text-m-text-muted mt-0.5">{row.detail}</p>
                        <p className="text-[11px] text-green-400 mt-1">Lifting the mix</p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-m-text-muted">{digIn && digIn.summary ? digIn.summary : "No scorecard drivers in this filter."}</p>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
