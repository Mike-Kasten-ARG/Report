"use client";
// @ts-nocheck

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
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
import CustomerChooser from "../../components/CustomerChooser";
import KPICard from "../../components/KPICard";
import { compactMoney } from "../../components/OpenOrderControls";
import { ScorecardDigIn } from "../../components/ScorecardDigInDrawer";
import { ASK_MIKE_TAB_ID, canAccessTab } from "../../lib/nav/tabs";
import { buildCustomerDigIn, emptyDigIn } from "../../lib/scorecardDigIn";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function money(n: any) {
  return compactMoney(Number(n) || 0);
}

function trendText(pct: any, vs: any) {
  if (pct == null || !Number.isFinite(Number(pct))) return undefined;
  const rounded = Number(pct);
  return (rounded >= 0 ? "+" : "") + rounded.toFixed(1) + "% vs " + vs;
}

function fmtDate(value: any) {
  const text = String(value || "").slice(0, 10);
  return text || "—";
}

function KpiLink({ href, children }: { href: string; children: any }) {
  return (
    <Link href={href} className="block h-full cursor-pointer" title="Open matching dashboard">
      {children}
    </Link>
  );
}

function SliceError({ label, error }: { label: string; error?: string }) {
  if (!error) return null;
  return <p className="text-xs text-red-300 mt-2">{label} unavailable: {error}</p>;
}

function MiniTable({ columns, rows, empty }: { columns: any[]; rows: any[]; empty: string }) {
  if (!rows || !rows.length) {
    return <p className="text-sm text-m-text-muted">{empty}</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-m-border">
            {columns.map(function (col: any) {
              return (
                <th key={col.key} className="px-3 py-2 text-left text-[11px] uppercase tracking-wide text-m-text-muted font-medium">
                  {col.label}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map(function (row: any, idx: number) {
            return (
              <tr key={idx} className="border-b border-m-border/60">
                {columns.map(function (col: any) {
                  const raw = row[col.key];
                  const value = col.format === "money" ? money(raw) : col.format === "date" ? fmtDate(raw) : raw == null || raw === "" ? "—" : raw;
                  return (
                    <td key={col.key} className="px-3 py-2 text-white/90 whitespace-nowrap">
                      {value}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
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
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const customer = searchParams.get("customer") || "";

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

  const suffix = useMemo(
    function () {
      const params = new URLSearchParams();
      if (query.year) params.set("year", query.year);
      if (query.month) params.set("month", query.month);
      if (query.salesman) params.set("salesman", query.salesman);
      if (query.branch) params.set("branch", query.branch);
      if (customer) params.set("customer", customer);
      const qs = params.toString();
      return qs ? "?" + qs : "";
    },
    [query.year, query.month, query.salesman, query.branch, customer]
  );

  useEffect(
    function () {
      setLoading(true);
      setError(null);
      fetch("/api/mikes-360/customer" + suffix)
        .then(function (r) {
          return r.json();
        })
        .then(function (d) {
          if (d && d.error) setError(d.error);
          else {
            setData(d);
            if (!customer && d && d.selectedCustomer) setCustomer(d.selectedCustomer);
          }
          setLoading(false);
        })
        .catch(function (err) {
          setError(err.message || "Failed to fetch data");
          setLoading(false);
        });
    },
    [suffix]
  );

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Customer 360</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const identity = data && data.identity;
  const sales = data && data.sales;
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
    { name: "Sales", thisSpan: (sales && sales.ytd) || 0, priorSpan: (sales && sales.lytd) || 0 },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <div>
          <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold">Mike&apos;s 360 Data</p>
          <h1 className="text-2xl font-bold text-white mt-1">Customer 360</h1>
          <p className="text-sm text-m-text-muted mt-1 max-w-3xl">
            One account, assembled from the tenant dashes you already have — invoices, AR, open orders, quotes, and the
            customer scorecard. Numbers are not invented.
          </p>
          <p className="text-xs text-m-text-muted mt-1">
            {(query.year ? query.year : "Last 3 years") +
              (query.month ? " · month " + query.month : "") +
              (query.salesman ? " · " + query.salesman : " · All salesmen") +
              (query.branch ? " · branch " + query.branch : " · All branches")}
          </p>
        </div>
        {identity ? (
          <ScorecardDigIn model={digIn} />
        ) : null}
      </div>

      <div className="mb-6">
        <CustomerChooser customers={(data && data.customers) || []} value={(identity && identity.cust) || customer} onChange={setCustomer} />
      </div>

      {!identity ? (
        <p className="text-m-text-muted">Choose a customer to open the 360.</p>
      ) : (
        <>
          <AskMikeSummary
            name={identity.name}
            letter={identity.letter}
            score={selected && selected.score != null ? Number(selected.score) : null}
            scoreHref={hrefs.scorecard || "/executive-scorecards/customer"}
            brief={data && data.mikeBrief}
            sources={(data && data.sources) || []}
            mikeSource={data && data.mikeSource}
            canAskMike={canAskMike}
          />

          <div className="bg-m-card rounded-lg border border-m-border p-5 mb-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold">Identity</p>
                <h2 className="text-xl font-bold text-white mt-1">{identity.name}</h2>
                <p className="text-sm text-m-text-muted mt-1">
                  Customer # {identity.cust}
                  {identity.branch ? " · Branch " + identity.branch : ""}
                  {identity.salesman ? " · " + identity.salesman : ""}
                </p>
                {identity.letterLabel ? <p className="text-xs text-m-text-muted mt-1">{identity.letterLabel}</p> : null}
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href={hrefs.invoices || "#"} className="text-xs px-2 py-1 rounded border border-m-border text-m-text-muted hover:text-white">
                  Invoices
                </Link>
                <Link href={hrefs.ar || "#"} className="text-xs px-2 py-1 rounded border border-m-border text-m-text-muted hover:text-white">
                  Open AR
                </Link>
                <Link href={hrefs.orders || "#"} className="text-xs px-2 py-1 rounded border border-m-border text-m-text-muted hover:text-white">
                  Open orders
                </Link>
                <Link href={hrefs.quotes || "#"} className="text-xs px-2 py-1 rounded border border-m-border text-m-text-muted hover:text-white">
                  Quotes
                </Link>
                <Link href={hrefs.scorecard || "#"} className="text-xs px-2 py-1 rounded border border-m-border text-m-text-muted hover:text-white">
                  Scorecard
                </Link>
              </div>
            </div>
          </div>

          <h2 className="text-sm font-medium text-m-text-muted uppercase tracking-wide mb-3">Sales &amp; GP</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <KpiLink href={hrefs.invoices || "/invoice-dash/drilldown"}>
              <KPICard
                title="YTD sales"
                value={money(sales && sales.ytd)}
                trend={trendText(sales && sales.growthPct, sales && sales.vsLabel ? sales.vsLabel : "LYTD")}
                trendUp={!sales || sales.growthPct == null || sales.growthPct >= 0}
                subtitle={sales && sales.invoices ? sales.invoices + " invoices" : "From customer scorecard"}
              />
            </KpiLink>
            <KpiLink href={hrefs.invoices || "/invoice-dash/drilldown"}>
              <KPICard title="LYTD sales" value={money(sales && sales.lytd)} subtitle={sales && sales.vsLabel ? "Same span " + sales.vsLabel : "Last year to date"} />
            </KpiLink>
            <KpiLink href={hrefs.invoices || "/invoice-dash/drilldown"}>
              <KPICard
                title="YTD GP"
                value={money(sales && sales.gp)}
                subtitle={sales && sales.gpPct != null ? sales.gpPct.toFixed(1) + "% of sales" : "Gross profit $"}
              />
            </KpiLink>
            <KpiLink href={hrefs.scorecard || "/executive-scorecards/customer"}>
              <KPICard
                title="Scorecard"
                value={selected && selected.score != null ? Number(selected.score).toFixed(1) : "—"}
                subtitle={
                  selected && selected.rank != null
                    ? "Rank " + selected.rank + (data.scorecard && data.scorecard.peers ? " of " + data.scorecard.peers : "")
                    : "Peer rank"
                }
              />
            </KpiLink>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-8">
            <ChartContainer title="YTD vs LYTD">
              <p className="text-[10px] text-m-text-muted mb-2">Sales from the customer scorecard (invoice mdse) — this span vs last year.</p>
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
            <ChartContainer title="Open AR aging">
              <p className="text-[10px] text-m-text-muted mb-2">Balance by days-open from AR Open invoices.</p>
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
          </div>

          <h2 className="text-sm font-medium text-m-text-muted uppercase tracking-wide mb-3">Open AR</h2>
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
                value={money(quotes && quotes.kpis && quotes.kpis.quoted)}
                subtitle={
                  quotes && quotes.kpis
                    ? quotes.kpis.quotes +
                      " quotes" +
                      (quotes.kpis.openPct != null ? " · " + Number(quotes.kpis.openPct).toFixed(0) + "% open" : "")
                    : "Open quotes"
                }
              />
            </KpiLink>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-8">
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-m-text-muted">Recent invoices</h3>
                <Link href={hrefs.invoices || "#"} className="text-[11px] text-[#c2185b]">
                  Open invoice raw data →
                </Link>
              </div>
              <MiniTable
                empty="No invoices in this filter."
                columns={[
                  { key: "invoiceNum", label: "Invoice #" },
                  { key: "invDate", label: "Date", format: "date" },
                  { key: "salesman", label: "Salesman" },
                  { key: "mdseAmt", label: "MDSE", format: "money" },
                  { key: "gp", label: "GP $", format: "money" },
                ]}
                rows={(invoices && invoices.recent) || []}
              />
              <SliceError label="Invoices" error={data && data.invoices && data.invoices.error} />
            </div>
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-m-text-muted">Open orders</h3>
                <Link href={hrefs.orders || "#"} className="text-[11px] text-[#c2185b]">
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
              />
              <SliceError label="Orders" error={data && data.orders && data.orders.error} />
            </div>
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-m-text-muted">Quotes outstanding</h3>
                <Link href={hrefs.quotes || "#"} className="text-[11px] text-[#c2185b]">
                  Open quotes dash →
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
              />
              <SliceError label="Quotes" error={data && data.quotes && data.quotes.error} />
            </div>
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-m-text-muted">Scorecard drivers</h3>
                <Link href={hrefs.scorecard || "#"} className="text-[11px] text-[#c2185b]">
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
      )}
    </div>
  );
}
