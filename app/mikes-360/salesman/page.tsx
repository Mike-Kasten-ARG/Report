"use client";
// @ts-nocheck

import Link from "next/link";
import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { overlaySalesmanName } from "../../lib/demo/overlay";
import { useDemoMode } from "../../lib/demo/useDemoMode";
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
import EntityChooser from "../../components/EntityChooser";
import KPICard from "../../components/KPICard";
import { compactMoney } from "../../components/OpenOrderControls";
import { ScorecardDigIn } from "../../components/ScorecardDigInDrawer";
import {
  KpiLink,
  MiniTable,
  Mikes360Error,
  Mikes360Header,
  Mikes360Identity,
  Mikes360Loading,
  Mikes360Trust,
  SliceError,
  money,
  trendText,
} from "../../components/mikes360/shell";
import { ASK_MIKE_TAB_ID, canAccessTab } from "../../lib/nav/tabs";
import { use360Load, withSkipNarrative } from "../../lib/mikes360/use360Load";
import { querySuffix } from "../../lib/auth/tenantFilter";
import { buildSalesDigIn, emptyDigIn } from "../../lib/scorecardDigIn";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function salesmanChooserOption(row: any, demoMode: boolean) {
  if (row && typeof row === "object") {
    const id = String(row.salesman || row.id || row.code || row.name || "").trim();
    const name = String(row.name || row.salesman || id).trim();
    const code = row.code == null ? "" : String(row.code).trim();
    const label = demoMode ? overlaySalesmanName(name) : name;
    return { id: id || name, name: label || id, sub: code && code !== name ? code : "" };
  }
  const name = String(row == null ? "" : row).trim();
  return { id: name, name: demoMode ? overlaySalesmanName(name) : name, sub: "" };
}

export default function Salesman360Page() {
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
  const { enabled: demoMode } = useDemoMode();
  const salesman = searchParams.get("salesman") || "";
  const salesmanLabel = demoMode && salesman ? overlaySalesmanName(salesman) : salesman;

  const setSalesman = useCallback(
    function (next: string) {
      const params = new URLSearchParams(searchParams.toString());
      if (!next) params.delete("salesman");
      else params.set("salesman", next);
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  const suffix = useMemo(
    function () {
      const params = new URLSearchParams();
      if (query.year) params.set("year", query.year);
      if (query.month) params.set("month", query.month);
      if (salesman) params.set("salesman", salesman);
      if (query.branch) params.set("branch", query.branch);
      return withSkipNarrative(querySuffix(params, query.tenantId));
    },
    [query.year, query.month, salesman, query.branch, query.tenantId]
  );
  const { data, loading, error, filling, fromCache, cachedAt, fetchedAt } = use360Load(
    "/api/mikes-360/salesman" + suffix
  );

  const identity = (data && data.identity) || (salesman ? { name: salesman, code: "", letter: "", letterLabel: "" } : null);
  const sales = data && data.sales;
  const hrefs = (data && data.hrefs) || {};
  const ar = data && data.ar && data.ar.data;
  const orders = data && data.orders && data.orders.data;
  const invoices = data && data.invoices && data.invoices.data;
  const quotes = data && data.quotes && data.quotes.data;
  const topCustomers = data && data.topCustomers && data.topCustomers.data;
  const margin = data && data.margin && data.margin.data;
  const book = data && data.customerScorecard && data.customerScorecard.data;
  const selected = data && data.scorecard;
  const filters = { year: query.year, month: query.month, salesman: salesman, branch: query.branch };
  const digIn =
    (data && data.digIn) ||
    (data && data.scorecard ? buildSalesDigIn(data.scorecard, filters) : null) ||
    emptyDigIn("Sales", filters);
  const compare = [
    { name: "Sales", thisSpan: (sales && sales.ytd) || 0, priorSpan: (sales && sales.lytd) || 0 },
    { name: "GP", thisSpan: (sales && sales.gp) || 0, priorSpan: (sales && sales.gpLy) || 0 },
  ];
  const chooserOptions = ((data && data.salesmen) || []).map(function (row: any) {
    return salesmanChooserOption(row, demoMode);
  }).filter(function (row: any) {
    return row.id && row.name;
  });

  return (
    <div>
      <Mikes360Header
        title="Salesman 360"
        blurb="Invoices, scorecards, open orders, quotes, and margin for this salesperson."
        filterLine={
          (query.year ? query.year : "Last 3 years") +
          (query.month ? " · month " + query.month : "") +
          (salesman ? " · " + salesmanLabel : " · Pick a salesman") +
          (query.branch ? " · branch " + query.branch : " · All branches")
        }
        action={identity ? <ScorecardDigIn model={digIn} /> : null}
      />

      <div className="mb-6">
        <EntityChooser
          label="Salesman"
          placeholder="Search salesman name or code"
          emptyLabel="No matching salesmen"
          noneLabel="Choose a salesman to open the 360"
          options={chooserOptions}
          value={salesman}
          selectedName={(identity && identity.name) || salesmanLabel}
          onChange={setSalesman}
        />
      </div>

      <Mikes360Trust
        asOf={data && (data.asOf || (data.windows && data.windows.asOf))}
        cachedAt={cachedAt}
        fetchedAt={fetchedAt}
        fromCache={fromCache}
        loading={loading && !data}
        filling={filling}
      />
      {error ? <Mikes360Error title="Salesman 360" error={error} /> : null}
      {loading && !data ? <Mikes360Loading /> : null}
      {!identity && !loading ? (
        <p className="text-m-text-muted">Choose a salesman to open the 360.</p>
      ) : identity && data ? (
        <>
          <AskMikeSummary
            name={identity.name}
            letter={identity.letter}
            score={selected && selected.score != null ? Number(selected.score) : null}
            scoreHref={hrefs.scorecard || "/executive-scorecards/sales"}
            scoreTitle="Open Sales Scorecard"
            prompt={"How healthy is " + identity.name + ", and what should I do next?"}
            brief={data && data.mikeBrief}
            sources={(data && data.sources) || []}
            mikeSource={data && data.mikeSource}
            canAskMike={canAskMike}
          />

          <Mikes360Identity
            title={identity.name}
            subtitle={
              (identity.code && identity.code !== identity.name ? "Salesman code " + identity.code + " · " : "") +
              (identity.letterLabel || "Sales scorecard")
            }
            links={[
              { href: hrefs.invoices, label: "Invoice Dash" },
              { href: hrefs.scorecard, label: "Sales scorecard" },
              { href: hrefs.customerScorecard, label: "Customer scorecard" },
              { href: hrefs.margin, label: "Margin" },
              { href: hrefs.orders, label: "Open orders" },
              { href: hrefs.quotes, label: "Quotes" },
            ]}
          />

          <h2 className="text-sm font-medium text-m-text-muted uppercase tracking-wide mb-3">Sales &amp; GP</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <KpiLink href={hrefs.invoices || "/invoice-dash/overview"}>
              <KPICard
                title="YTD sales"
                value={money(sales && sales.ytd)}
                trend={trendText(sales && sales.growthPct, sales && sales.vsLabel ? sales.vsLabel : "LYTD")}
                trendUp={!sales || sales.growthPct == null || sales.growthPct >= 0}
                subtitle={sales && sales.invoices ? sales.invoices + " invoices" : "From sales scorecard / KPIs"}
              />
            </KpiLink>
            <KpiLink href={hrefs.invoices || "/invoice-dash/overview"}>
              <KPICard title="LYTD sales" value={money(sales && sales.lytd)} subtitle={sales && sales.vsLabel ? "Same span " + sales.vsLabel : "Last year to date"} />
            </KpiLink>
            <KpiLink href={hrefs.margin || "/invoice-dash/margin"}>
              <KPICard
                title="YTD GP"
                value={money(sales && sales.gp)}
                subtitle={sales && sales.gpPct != null ? sales.gpPct.toFixed(1) + "% of sales" : "Gross profit $"}
              />
            </KpiLink>
            <KpiLink href={hrefs.scorecard || "/executive-scorecards/sales"}>
              <KPICard
                title="Sales scorecard"
                value={selected && selected.score != null ? Number(selected.score).toFixed(1) : "—"}
                subtitle={identity.letterLabel || "YoY grade"}
              />
            </KpiLink>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-8">
            <ChartContainer title="YTD vs LYTD">
              <p className="text-[10px] text-m-text-muted mb-2">Sales and GP$ from the sales scorecard — this span vs last year.</p>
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
            <ChartContainer title="Monthly billed">
              <p className="text-[10px] text-m-text-muted mb-2">Invoice KPI monthly merchandise for this salesman filter.</p>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={(sales && sales.monthly) || []} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                    <XAxis dataKey="month" tick={TICK} />
                    <YAxis tick={TICK} tickFormatter={function (v) { return compactMoney(Number(v)); }} />
                    <Tooltip formatter={function (v) { return compactMoney(Number(v || 0)); }} />
                    <Bar dataKey="revenue" name="Merchandise amount" fill="#c2185b" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <SliceError label="KPIs" error={data && data.errors && data.errors[0]} />
            </ChartContainer>
          </div>

          <h2 className="text-sm font-medium text-m-text-muted uppercase tracking-wide mb-3">Book &amp; pipeline</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            <KpiLink href={hrefs.customerScorecard || "/executive-scorecards/customer"}>
              <KPICard
                title="Active customers"
                value={sales && sales.customers != null ? String(sales.customers) : "—"}
                subtitle={book && book.bookSize != null ? book.bookSize + " on the customer scorecard" : "Distinct billed accounts"}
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
            <KpiLink href={hrefs.ar || "/ar-ap-dash/open"}>
              <KPICard
                title="Open AR"
                value={money(ar && ar.kpis && ar.kpis.balance)}
                subtitle={
                  ar && ar.kpis && ar.kpis.overdueAmt
                    ? money(ar.kpis.overdueAmt) + " overdue"
                    : "Receivables on this book"
                }
              />
            </KpiLink>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-8">
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-m-text-muted">Top customers</h3>
                <Link href={hrefs.topCustomers || "#"} className="text-[11px] text-m-accent">
                  Invoice top customers →
                </Link>
              </div>
              <MiniTable
                empty="No customers in this salesman filter."
                columns={[
                  {
                    key: "name",
                    label: "Customer",
                    href: function (row: any) {
                      return hrefs.customerScorecard
                        ? hrefs.customerScorecard + (hrefs.customerScorecard.indexOf("?") >= 0 ? "&" : "?") + "customer=" + encodeURIComponent(row.cust || "")
                        : "/executive-scorecards/customer?customer=" + encodeURIComponent(row.cust || "");
                    },
                  },
                  { key: "sales", label: "YTD $", format: "money" },
                  { key: "gp", label: "GP $", format: "money" },
                  { key: "gpPct", label: "GP%", format: "pct" },
                  { key: "growthPct", label: "YoY", format: "pct" },
                ]}
                rows={(topCustomers && topCustomers.rows) || []}
                filling={filling}
              />
              <SliceError label="Top customers" error={data && data.topCustomers && data.topCustomers.error} />
            </div>
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-m-text-muted">Margin signals</h3>
                <Link href={hrefs.margin || "#"} className="text-[11px] text-m-accent">
                  Margin Report →
                </Link>
              </div>
              <MiniTable
                empty="No GP$ drops flagged for this salesman."
                columns={[
                  { key: "name", label: "Account / product" },
                  { key: "sales", label: "Sales", format: "money" },
                  { key: "margin", label: "GP $", format: "money" },
                  { key: "drop", label: "GP vs LY", format: "money" },
                ]}
                rows={(margin && margin.needsAttention) || []}
                filling={filling}
              />
              <SliceError label="Margin" error={data && data.margin && data.margin.error} />
            </div>
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-m-text-muted">Recent invoices</h3>
                <Link href={hrefs.invoiceDetail || hrefs.invoices || "#"} className="text-[11px] text-m-accent">
                  Open invoice raw data →
                </Link>
              </div>
              <MiniTable
                empty="No invoices in this filter."
                columns={[
                  { key: "invoiceNum", label: "Invoice #" },
                  { key: "invDate", label: "Date", format: "date" },
                  { key: "custNm", label: "Customer" },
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
                <h3 className="text-sm font-medium text-m-text-muted">Open orders</h3>
                <Link href={hrefs.orders || "#"} className="text-[11px] text-m-accent">
                  Open orders dash →
                </Link>
              </div>
              <MiniTable
                empty="No open orders attributed to this salesman (orders/quotes match slsman code, not always the display name)."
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
                <h3 className="text-sm font-medium text-m-text-muted">Quotes outstanding</h3>
                <Link href={hrefs.quotes || "#"} className="text-[11px] text-m-accent">
                  Quotes dash →
                </Link>
              </div>
              <MiniTable
                empty="No open quotes attributed to this salesman (quotes match slsman code)."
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
                <h3 className="text-sm font-medium text-m-text-muted">Scorecard drivers</h3>
                <Link href={hrefs.scorecard || "#"} className="text-[11px] text-m-accent">
                  Full sales scorecard →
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
              {book && book.bookSize ? (
                <p className="text-xs text-m-text-muted mt-3">
                  Customer scorecard lists {book.bookSize} accounts on this salesman filter.{" "}
                  <Link href={hrefs.customerScorecard || "#"} className="text-m-accent">
                    Open the book →
                  </Link>
                </p>
              ) : null}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
