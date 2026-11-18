"use client";
// @ts-nocheck

import Link from "next/link";
import { useCallback, useMemo } from "react";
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
import KPICard from "../../components/KPICard";
import { compactMoney } from "../../components/OpenOrderControls";
import { ScorecardDigIn } from "../../components/ScorecardDigInDrawer";
import VendorChooser from "../../components/VendorChooser";
import { ASK_MIKE_TAB_ID, canAccessTab } from "../../lib/nav/tabs";
import { use360Load, withSkipNarrative } from "../../lib/mikes360/use360Load";
import { querySuffix } from "../../lib/auth/tenantFilter";
import { buildVendorDigIn, emptyDigIn } from "../../lib/scorecardDigIn";
import { overlaySalesmanName, overlayVendorName } from "../../lib/demo/overlay";
import { useDemoMode } from "../../lib/demo/useDemoMode";
import { DataTimestamp, DashPageSkeleton, LoadStatus, TableSkeleton } from "../../components/DashLoadStates";
import { Mikes360SliceGate } from "../../components/mikes360/shell";
import { customer360Period, scorecardDriverPeriod, sidebarScopeLabel } from "../../lib/mikes360/customer360Period";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";
import { UiError } from "../../components/UiStates";
import { isPickOneTenantError } from "../../lib/tenantScopeConstants";
import { formatDate } from "../../lib/format/display";
import { NO_RECEIPT_DATA_LOADED } from "../../lib/receiptFeed";
import { formatLevelPct } from "../../lib/formatSigned";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function money(n: any) {
  return compactMoney(Number(n) || 0);
}

function shownMoney(pending: boolean, filling: boolean, n: any) {
  if (pending) return filling ? "Loading" : "—";
  return money(n);
}

function shownCount(pending: boolean, filling: boolean, n: any, noun: string, fallback: string) {
  if (pending) return filling ? "Loading" : fallback;
  if (n == null || !Number.isFinite(Number(n))) return fallback;
  return Number(n).toLocaleString("en-US") + " " + noun;
}

function vendorSidebarLine(query: any, demoMode: boolean) {
  return (
    "Sidebar · " +
    sidebarScopeLabel(query.year, query.month) +
    (query.salesman
      ? " · " + (demoMode ? overlaySalesmanName(query.salesman) : query.salesman)
      : " · All salesmen") +
    (query.branch ? " · branch " + query.branch : " · All branches")
  );
}

function trendText(pct: any, vs: any) {
  if (pct == null || !Number.isFinite(Number(pct))) return undefined;
  const rounded = Number(pct);
  return (rounded >= 0 ? "+" : "") + rounded.toFixed(1) + "% vs " + vs;
}

function fmtDate(value: any) {
  return formatDate(value);
}

function KpiLink({ href, children }: { href: string; children: any }) {
  return (
    <Link href={href} className="block h-full cursor-pointer" title="Open matching dashboard">
      {children}
    </Link>
  );
}

function SliceError({ label, error }: { label: string; error?: string }) {
  if (!error || isPickOneTenantError(error)) return null;
  return <p className="text-xs text-red-300 mt-2">{label} unavailable: {error}</p>;
}

function MiniTable({
  columns,
  rows,
  empty,
  filling,
}: {
  columns: any[];
  rows: any[];
  empty: string;
  filling?: boolean;
}) {
  if (filling && (!rows || !rows.length)) {
    return <TableSkeleton rows={4} />;
  }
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

export default function Vendor360Page() {
  const query = useInvoiceQuery();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { data: session } = useSession();
  const { enabled: demoMode } = useDemoMode();
  const canAskMike = canAccessTab(
    {
      isMaster: !!(session && session.user && session.user.isMaster),
      allowedTabs: session && session.user ? session.user.allowedTabs : null,
    },
    ASK_MIKE_TAB_ID
  );
  const vendor = searchParams.get("vendor") || "";

  const setVendor = useCallback(
    function (next: string) {
      const params = new URLSearchParams(searchParams.toString());
      if (!next) params.delete("vendor");
      else params.set("vendor", next);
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
      if (vendor) params.set("vendor", vendor);
      return withSkipNarrative(querySuffix(params, query.tenantId));
    },
    [query.year, query.month, query.salesman, query.branch, query.tenantId, vendor]
  );
  const { data, loading, error, filling, fromCache, cachedAt, fetchedAt } = use360Load(
    "/api/mikes-360/vendor" + suffix
  );

  const identity =
    (data && data.identity) || (vendor ? { vendor: vendor, name: vendor, letter: "", letterLabel: "" } : null);
  const sell = data && data.sellThrough;
  const hrefs = (data && data.hrefs) || {};
  const purchasing = data && data.purchasing && data.purchasing.data;
  const ap = data && data.ap && data.ap.data;
  const selected = data && data.scorecard && data.scorecard.selected;
  const filters = { year: query.year, month: query.month, salesman: query.salesman, branch: query.branch };
  const digIn =
    (data && data.digIn) ||
    (data && data.scorecard ? buildVendorDigIn(data.scorecard, filters) : null) ||
    emptyDigIn("Vendor", filters);
  const compare = [
    { name: "Sell-through", thisSpan: (sell && sell.ytd) || 0, priorSpan: (sell && sell.lytd) || 0 },
  ];
  const bookPeriod = customer360Period(query.year, query.month);
  const purchasingPending = !(data && data.purchasing && data.purchasing.data && !data.purchasing.pending);
  const apPending = !(data && data.ap && data.ap.data && !data.ap.pending);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <div>
          <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold">Mike&apos;s 360 Data</p>
          <h1 className="text-2xl font-bold text-white mt-1">Vendor 360</h1>
          <p className="text-sm text-m-text-muted mt-1 max-w-3xl">
            Open purchase orders, receipts, late inbound, payables, and the scorecard for this supplier.
          </p>
          <p className="text-xs text-m-text-muted mt-1">{vendorSidebarLine(query, demoMode)}</p>
        </div>
        {identity ? <ScorecardDigIn model={digIn} /> : null}
      </div>

      <div className="mb-6">
        <VendorChooser
          vendors={(data && data.vendors) || []}
          value={(identity && identity.vendor) || vendor}
          selectedName={identity && identity.name}
          onChange={setVendor}
        />
      </div>

      <DataTimestamp
        asOf={data && (data.asOf || (data.windows && data.windows.asOf))}
        calculatedAt={fetchedAt}
        cachedAt={fromCache ? cachedAt : null}
        refreshing={!!(fromCache && (loading || filling))}
        extra="These totals come from the dashboards you already use."
      />
      <LoadStatus
        loading={loading && !data}
        filling={filling}
        fromCache={fromCache}
        personality={
          filling
            ? fromCache
              ? "Cached 360 is up — filling charts and tables…"
              : "Reading the books… KPIs first."
            : loading && !data
              ? "Reading the books… KPIs first."
              : undefined
        }
      />
      {error && !data ? (
        <div className="mb-6">
          <UiError error={error} />
        </div>
      ) : null}
      {loading && !data ? <DashPageSkeleton kpis={4} charts={1} tables={1} /> : null}
      {!identity && !loading ? (
        <p className="text-m-text-muted">Choose a vendor to open the 360.</p>
      ) : identity && data ? (
        <>
          <AskMikeSummary
            name={identity.name}
            letter={identity.letter}
            score={selected && selected.score != null ? Number(selected.score) : null}
            scoreHref={hrefs.scorecard || "/executive-scorecards/vendor"}
            brief={data && data.mikeBrief}
            sources={(data && data.sources) || []}
            mikeSource={data && data.mikeSource}
            canAskMike={canAskMike}
            entityWord="vendor"
            scoreTitle="Open Vendor Scorecard"
          />

          <div className="bg-m-card rounded-lg border border-m-border p-5 mb-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold">Identity</p>
                <h2 className="text-xl font-bold text-white mt-1">{identity.name}</h2>
                <p className="text-sm text-m-text-muted mt-1">
                  Vendor # {demoMode ? overlayVendorName(identity.vendor) : identity.vendor}
                </p>
                {identity.letterLabel ? <p className="text-xs text-m-text-muted mt-1">{identity.letterLabel}</p> : null}
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href={hrefs.openPos || "#"} className="text-xs px-2 py-1 rounded border border-m-border text-m-text-muted hover:text-white">
                  Open POs
                </Link>
                <Link href={hrefs.receipts || "#"} className="text-xs px-2 py-1 rounded border border-m-border text-m-text-muted hover:text-white">
                  Receipts
                </Link>
                <Link href={hrefs.lateInbound || "#"} className="text-xs px-2 py-1 rounded border border-m-border text-m-text-muted hover:text-white">
                  Late inbound
                </Link>
                <Link href={hrefs.ap || "#"} className="text-xs px-2 py-1 rounded border border-m-border text-m-text-muted hover:text-white">
                  Open AP
                </Link>
                <Link href={hrefs.scorecard || "#"} className="text-xs px-2 py-1 rounded border border-m-border text-m-text-muted hover:text-white">
                  Scorecard
                </Link>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-3">
            <h2 className="text-sm font-medium text-m-text-muted uppercase tracking-wide">Purchasing</h2>
            <p className="text-xs text-m-text-muted">
              Open POs and late inbound · current book. Receipts and ordered $ · {bookPeriod.currentLabel}
            </p>
          </div>
          <Mikes360SliceGate ready={!purchasingPending} filling={filling && purchasingPending} kind="kpis">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <KpiLink href={hrefs.openPos || "/purchasing-dash/open-pos"}>
              <KPICard
                title="Open POs"
                value={shownMoney(purchasingPending, filling, purchasing && purchasing.kpis && purchasing.kpis.openValue)}
                subtitle={shownCount(
                  purchasingPending,
                  filling,
                  purchasing && purchasing.kpis && purchasing.kpis.openCount,
                  "POs",
                  "Open purchase orders"
                )}
              />
            </KpiLink>
            <KpiLink href={hrefs.receipts || "/purchasing-dash/receipts"}>
              <KPICard
                title={bookPeriod.currentKind + " receipts"}
                value={
                  purchasing && purchasing.receiptFeedLoaded === true
                    ? shownMoney(purchasingPending, filling, purchasing && purchasing.kpis && purchasing.kpis.receiptsYtd)
                    : purchasingPending || filling
                      ? shownMoney(purchasingPending, filling, purchasing && purchasing.kpis && purchasing.kpis.receiptsYtd)
                      : NO_RECEIPT_DATA_LOADED
                }
                status={!(purchasingPending || filling) && !(purchasing && purchasing.receiptFeedLoaded === true)}
                subtitle={
                  purchasing && purchasing.receiptFeedLoaded === true
                    ? shownCount(
                        purchasingPending,
                        filling,
                        purchasing && purchasing.kpis && purchasing.kpis.receiptsYtdCount,
                        "receipts",
                        bookPeriod.currentLabel
                      )
                    : purchasingPending || filling
                      ? shownCount(
                          purchasingPending,
                          filling,
                          purchasing && purchasing.kpis && purchasing.kpis.receiptsYtdCount,
                          "receipts",
                          bookPeriod.currentLabel
                        )
                      : NO_RECEIPT_DATA_LOADED
                }
              />
            </KpiLink>
            <KpiLink href={hrefs.lateInbound || "/purchasing-dash/late-inbound"}>
              <KPICard
                title="Late inbound"
                value={shownMoney(purchasingPending, filling, purchasing && purchasing.kpis && purchasing.kpis.lateValue)}
                subtitle={shownCount(
                  purchasingPending,
                  filling,
                  purchasing && purchasing.kpis && purchasing.kpis.lateCount,
                  "late POs",
                  "Open POs past due"
                )}
              />
            </KpiLink>
            <KpiLink href={hrefs.vendors || "/purchasing-dash/vendors"}>
              <KPICard
                title={bookPeriod.currentKind + " ordered"}
                value={
                  purchasingPending
                    ? shownMoney(true, filling, 0)
                    : purchasing && purchasing.kpis && purchasing.kpis.orderedYtd != null
                      ? money(purchasing.kpis.orderedYtd)
                      : "—"
                }
                subtitle={purchasingPending ? (filling ? "Loading" : "Purchasing vendor rollup") : "Purchasing vendor rollup · " + bookPeriod.currentLabel}
              />
            </KpiLink>
          </div>
          </Mikes360SliceGate>
          <SliceError label="Purchasing" error={data && data.purchasing && data.purchasing.error} />

          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-3">
            <h2 className="text-sm font-medium text-m-text-muted uppercase tracking-wide">AP</h2>
            <p className="text-xs text-m-text-muted">Current open payables</p>
          </div>
          <Mikes360SliceGate ready={!apPending} filling={filling && apPending} kind="kpis">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <KpiLink href={hrefs.ap || "/ar-ap-dash/ap-open"}>
              <KPICard
                title="Open AP"
                value={shownMoney(apPending, filling, ap && ap.kpis && ap.kpis.balance)}
                subtitle={shownCount(apPending, filling, ap && ap.kpis && ap.kpis.invoices, "invoices", "Current payables")}
              />
            </KpiLink>
            <KpiLink href={hrefs.apOverdue || "/ar-ap-dash/ap-open"}>
              <KPICard
                title="Overdue"
                value={shownMoney(apPending, filling, ap && ap.kpis && ap.kpis.overdueAmt)}
                subtitle={ap && ap.kpis && ap.kpis.overduePct != null ? ap.kpis.overduePct.toFixed(0) + "% of open AP" : "Past due"}
              />
            </KpiLink>
            <KpiLink href={hrefs.ap || "/ar-ap-dash/ap-open"}>
              <KPICard
                title="Open discount"
                value={shownMoney(apPending, filling, ap && ap.kpis && ap.kpis.discount)}
                subtitle="From AP Open"
              />
            </KpiLink>
            <KpiLink href={hrefs.apOverdue || "/ar-ap-dash/ap-open"}>
              <KPICard
                title="Overdue invoices"
                value={
                  apPending
                    ? shownMoney(true, filling, 0)
                    : ap && ap.kpis && ap.kpis.overdueInvoices != null
                      ? String(ap.kpis.overdueInvoices)
                      : "—"
                }
                subtitle="Past-due AP invoices"
              />
            </KpiLink>
          </div>
          </Mikes360SliceGate>
          <SliceError label="AP" error={data && data.ap && data.ap.error} />

          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-3">
            <h2 className="text-sm font-medium text-m-text-muted uppercase tracking-wide">Scorecard sell-through</h2>
            <p className="text-xs text-m-text-muted">{bookPeriod.currentLabel}</p>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <KpiLink href={hrefs.scorecard || "/executive-scorecards/vendor"}>
              <KPICard
                title={bookPeriod.currentKind + " sell-through"}
                value={money(sell && sell.ytd)}
                trend={trendText(sell && sell.growthPct, sell && sell.vsLabel ? sell.vsLabel : "LYTD")}
                trendUp={!sell || sell.growthPct == null || sell.growthPct >= 0}
                subtitle={sell && sell.lines ? sell.lines + " invoice lines" : "From vendor scorecard"}
              />
            </KpiLink>
            <KpiLink href={hrefs.scorecard || "/executive-scorecards/vendor"}>
              <KPICard
                title={(bookPeriod.currentKind === "MTD" ? "LMTD" : "LYTD") + " sell-through"}
                value={money(sell && sell.lytd)}
                subtitle={bookPeriod.priorLabel}
              />
            </KpiLink>
            <KpiLink href={hrefs.scorecard || "/executive-scorecards/vendor"}>
              <KPICard
                title={bookPeriod.currentKind + " GP"}
                value={money(sell && sell.gp)}
                subtitle={sell && sell.gpPct != null ? sell.gpPct.toFixed(1) + "% of sell-through" : "Gross profit $"}
              />
            </KpiLink>
            <KpiLink href={hrefs.scorecard || "/executive-scorecards/vendor"}>
              <KPICard
                title="Fill %"
                value={formatLevelPct(sell && sell.fillPct, true)}
                subtitle={
                  sell && sell.returnPct != null
                    ? "Returns " + Number(sell.returnPct).toFixed(1) + "%"
                    : "Vendor scorecard fill"
                }
              />
            </KpiLink>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-8">
            <ChartContainer title={bookPeriod.currentKind + " vs " + bookPeriod.vsLabel + " sell-through"}>
              <p className="text-[10px] text-m-text-muted mb-2">
                {bookPeriod.currentLabel} vs {bookPeriod.priorLabel}. Invoice lines for this vendor&apos;s product.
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
            <ChartContainer title="Open AP aging">
              <p className="text-[10px] text-m-text-muted mb-2">Current open position · balance by days-open from AP Open invoices.</p>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={(ap && ap.aging) || []} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                    <XAxis dataKey="label" tick={TICK} />
                    <YAxis tick={TICK} tickFormatter={function (v) { return compactMoney(Number(v)); }} />
                    <Tooltip formatter={function (v) { return compactMoney(Number(v || 0)); }} />
                    <Bar dataKey="value" name="Balance" fill="#c2185b" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <SliceError label="AP" error={data && data.ap && data.ap.error} />
            </ChartContainer>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-8">
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-m-text-muted">Open POs</h3>
                <Link href={hrefs.openPos || "#"} className="text-[11px] text-m-accent">
                  Open POs dash →
                </Link>
              </div>
              <MiniTable
                empty="No open POs for this vendor."
                columns={[
                  { key: "poNum", label: "PO #" },
                  { key: "poDate", label: "PO date", format: "date" },
                  { key: "dueDate", label: "Due", format: "date" },
                  { key: "status", label: "Status" },
                  { key: "ageDays", label: "Age" },
                  { key: "openValue", label: "Open $", format: "money" },
                ]}
                rows={(purchasing && purchasing.openPos) || []}
                filling={filling}
              />
            </div>
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-m-text-muted">Receipts</h3>
                <Link href={hrefs.receipts || "#"} className="text-[11px] text-m-accent">
                  Receipts dash →
                </Link>
              </div>
              <MiniTable
                empty={
                  purchasing && purchasing.receiptFeedLoaded === true
                    ? "No receipts for this vendor in this filter."
                    : NO_RECEIPT_DATA_LOADED
                }
                columns={[
                  { key: "recDate", label: "Date", format: "date" },
                  { key: "poNum", label: "PO #" },
                  { key: "prod", label: "Product" },
                  { key: "qty", label: "Qty" },
                  { key: "ext", label: "Ext $", format: "money" },
                ]}
                rows={(purchasing && purchasing.receipts) || []}
                filling={filling}
              />
            </div>
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-m-text-muted">Late inbound</h3>
                <Link href={hrefs.lateInbound || "#"} className="text-[11px] text-m-accent">
                  Late inbound dash →
                </Link>
              </div>
              <MiniTable
                empty="No late inbound POs for this vendor."
                columns={[
                  { key: "poNum", label: "PO #" },
                  { key: "dueDate", label: "Due", format: "date" },
                  { key: "whyLate", label: "Why" },
                  { key: "ageDays", label: "Age" },
                  { key: "status", label: "Status" },
                  { key: "openValue", label: "Open $", format: "money" },
                  { key: "products", label: "Products" },
                ]}
                rows={(purchasing && purchasing.late) || []}
                filling={filling}
              />
            </div>
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-m-text-muted">Open AP</h3>
                <Link href={hrefs.ap || "#"} className="text-[11px] text-m-accent">
                  AP Open dash →
                </Link>
              </div>
              <MiniTable
                empty="No open AP invoices for this vendor."
                columns={[
                  { key: "invoiceNum", label: "Invoice #" },
                  { key: "invDate", label: "Date", format: "date" },
                  { key: "dueDate", label: "Due", format: "date" },
                  { key: "status", label: "Status" },
                  { key: "balance", label: "Balance", format: "money" },
                ]}
                rows={(ap && ap.recent) || []}
                filling={filling}
              />
            </div>
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-medium text-m-text-muted">Scorecard drivers</h3>
                  <p className="text-[11px] text-m-text-muted">
                    {scorecardDriverPeriod(
                      query.year,
                      query.month,
                      bookPeriod.currentLabel + " vs " + bookPeriod.priorLabel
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
