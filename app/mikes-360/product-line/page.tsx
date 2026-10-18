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
import EntityChooser from "../../components/EntityChooser";
import KPICard from "../../components/KPICard";
import { compactMoney } from "../../components/OpenOrderControls";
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
import { overlayProductLine } from "../../lib/demo/overlay";
import { useDemoMode } from "../../lib/demo/useDemoMode";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

export default function ProductLine360Page() {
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
  const productLine = query.productLines.length === 1 ? query.productLines[0] : "";
  const productLineLabel = demoMode && productLine ? overlayProductLine(productLine) : productLine;

  const setProductLine = useCallback(
    function (next: string) {
      const params = new URLSearchParams(searchParams.toString());
      if (!next) params.delete("productLine");
      else params.set("productLine", next);
      params.delete("line");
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
      if (productLine) params.set("productLine", productLine);
      if (query.priceGroup) params.set("priceGroup", query.priceGroup);
      return withSkipNarrative(querySuffix(params, query.tenantId));
    },
    [query.year, query.month, query.salesman, query.branch, query.tenantId, productLine, query.priceGroup]
  );
  const { data, loading, error, filling, fromCache, cachedAt, fetchedAt } = use360Load(
    "/api/mikes-360/product-line" + suffix
  );

  const identity =
    (data && data.identity) || (productLine ? { name: productLine, letter: "", letterLabel: "", score: null } : null);
  const sales = data && data.sales;
  const hrefs = (data && data.hrefs) || {};
  const products = data && data.products && data.products.data;
  const customers = data && data.customers && data.customers.data;
  const margin = data && data.margin && data.margin.data;
  const inventory = data && data.inventory && data.inventory.data;
  const gmroi = data && data.gmroi && data.gmroi.data;
  const shorts = data && data.shorts && data.shorts.data;
  const invoices = data && data.invoices && data.invoices.data;
  const returns = data && data.returns && data.returns.data;
  const compare = [
    { name: "Sales", thisSpan: (sales && sales.ytd) || 0, priorSpan: (sales && sales.lytd) || 0 },
    { name: "GP", thisSpan: (sales && sales.gp) || 0, priorSpan: (sales && sales.gpLy) || 0 },
  ];
  const chooserOptions = ((data && data.productLines) || []).map(function (row: any) {
    const id = row && typeof row === "object" ? row.id || row.value || row.name : String(row);
    const rawName = row && typeof row === "object" ? row.name || row.label || id : String(row);
    return { id: id, name: demoMode ? overlayProductLine(id) : rawName };
  });
  const filterLine =
    (query.year ? query.year : "Last 3 years") +
    (query.month ? " · month " + query.month : "") +
    (query.salesman ? " · " + query.salesman : " · All salesmen") +
    (query.branch ? " · branch " + query.branch : " · All branches") +
    (productLine ? " · " + productLineLabel : " · Pick a product line") +
    (query.priceGroup ? " · price group " + (demoMode ? overlayProductLine(query.priceGroup) : query.priceGroup) : "");

  return (
    <div>
      <Mikes360Header
        title="Product Line 360"
        blurb="One product line, assembled from the tenant dashes you already have — invoices, top SKUs, margin, inventory value, GMROI, shorts, and returns. Numbers are not invented."
        filterLine={filterLine}
      />

      <div className="mb-6">
        <EntityChooser
          label="Product line"
          placeholder="Search product line"
          emptyLabel="No matching product lines"
          noneLabel="Choose a product line to open the 360"
          options={chooserOptions}
          value={productLine || (identity && (identity.id || identity.name)) || ""}
          onChange={setProductLine}
        />
      </div>

      <Mikes360Trust
        asOf={data && (data.asOf || (data.inventory && data.inventory.asOf))}
        cachedAt={cachedAt}
        fetchedAt={fetchedAt}
        fromCache={fromCache}
        loading={loading && !data}
        filling={filling}
      />
      {error && !data ? <Mikes360Error title="Product Line 360" error={error} /> : null}
      {loading && !data ? <Mikes360Loading /> : null}
      {!identity && !loading ? (
        <p className="text-m-text-muted">
          {query.productLines.length > 1
            ? "Sidebar has more than one product line. Pick a single line to open the 360."
            : "Choose a product line to open the 360."}
        </p>
      ) : identity && data ? (
        <>
          <AskMikeSummary
            name={identity.name}
            letter={identity.letter}
            score={identity.score != null ? Number(identity.score) : null}
            scoreHref={hrefs.margin || "/invoice-dash/margin"}
            scoreTitle="Open Margin Report"
            prompt={"How healthy is product line " + identity.name + ", and what should I do next?"}
            brief={data && data.mikeBrief}
            sources={(data && data.sources) || []}
            mikeSource={data && data.mikeSource}
            canAskMike={canAskMike}
            entityWord="product line"
          />

          <Mikes360Identity
            title={identity.name}
            subtitle={
              (identity.letterLabel || "YoY sales + GP% mix") +
              (identity.skus ? " · " + identity.skus + " billed SKUs" : "") +
              (identity.customers ? " · " + identity.customers + " customers" : "")
            }
            note="There is no product-line scorecard. The letter is a mix grade vs last year, not a peer rank."
            links={[
              { href: hrefs.invoices, label: "Invoice Dash" },
              { href: hrefs.topProducts, label: "Top products" },
              { href: hrefs.margin, label: "Margin" },
              { href: hrefs.inventory, label: "Inventory" },
              { href: hrefs.gmroi, label: "GMROI" },
              { href: hrefs.shorts, label: "Shorts" },
              { href: hrefs.returns, label: "Returns" },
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
                subtitle={sales && sales.invoices ? sales.invoices + " invoices" : "Line EXT on this product line"}
              />
            </KpiLink>
            <KpiLink href={hrefs.invoices || "/invoice-dash/overview"}>
              <KPICard title="LYTD sales" value={money(sales && sales.lytd)} subtitle={sales && sales.vsLabel ? "Same span " + sales.vsLabel : "Last year to date"} />
            </KpiLink>
            <KpiLink href={hrefs.margin || "/invoice-dash/margin"}>
              <KPICard
                title="YTD GP"
                value={money(sales && sales.gp)}
                subtitle={sales && sales.gpPct != null ? sales.gpPct.toFixed(1) + "% of sales" : "Line GP$"}
              />
            </KpiLink>
            <KpiLink href={hrefs.topProducts || "/invoice-dash/top-products"}>
              <KPICard
                title="Billed SKUs"
                value={sales && sales.skus != null ? String(sales.skus) : "—"}
                subtitle={sales && sales.customers != null ? sales.customers + " customers" : "Distinct PROD this span"}
              />
            </KpiLink>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-8">
            <ChartContainer title="YTD vs LYTD">
              <p className="text-[10px] text-m-text-muted mb-2">Line EXT and GP$ for this product line — this span vs last year.</p>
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
              <p className="text-[10px] text-m-text-muted mb-2">Invoice line EXT by month for this product line filter.</p>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={(sales && sales.monthly) || []} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                    <XAxis dataKey="month" tick={TICK} />
                    <YAxis tick={TICK} tickFormatter={function (v) { return compactMoney(Number(v)); }} />
                    <Tooltip formatter={function (v) { return compactMoney(Number(v || 0)); }} />
                    <Bar dataKey="revenue" name="Line Amount" fill="#c2185b" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartContainer>
          </div>

          <h2 className="text-sm font-medium text-m-text-muted uppercase tracking-wide mb-3">Inventory &amp; cover</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            <KpiLink href={hrefs.inventory || "/inventory-dash/overview"}>
              <KPICard
                title="Stock value"
                value={money(inventory && inventory.kpis && inventory.kpis.totalValue)}
                subtitle={
                  inventory && inventory.kpis && inventory.kpis.productCount != null
                    ? inventory.kpis.productCount + " SKUs on hand"
                    : "Current inventory snapshot"
                }
              />
            </KpiLink>
            <KpiLink href={hrefs.gmroi || "/inventory-dash/gmroi"}>
              <KPICard
                title="GMROI"
                value={
                  gmroi && gmroi.kpis && gmroi.kpis.gmroiInfinite
                    ? "∞"
                    : gmroi && gmroi.kpis && gmroi.kpis.gmroi != null
                      ? Number(gmroi.kpis.gmroi).toFixed(2)
                      : inventory && inventory.kpis && inventory.kpis.gmroi != null
                        ? Number(inventory.kpis.gmroi).toFixed(2)
                        : "—"
                }
                subtitle={
                  gmroi && gmroi.kpis && gmroi.kpis.turns != null
                    ? Number(gmroi.kpis.turns).toFixed(1) + " turns"
                    : "12-week GP annualized / stock"
                }
              />
            </KpiLink>
            <KpiLink href={hrefs.shorts || "/inventory-dash/shorts"}>
              <KPICard
                title="Short $"
                value={money(shorts && shorts.kpis && shorts.kpis.shortValue)}
                subtitle={
                  shorts && shorts.kpis
                    ? shorts.kpis.atRiskSkus + " at-risk SKUs"
                    : "Peak weekly demand × 4 weeks"
                }
              />
            </KpiLink>
            <KpiLink href={hrefs.returns || "/returns-dash/products"}>
              <KPICard
                title="Returns"
                value={money(returns && returns.kpis && returns.kpis.returnSales)}
                subtitle={
                  returns && returns.kpis && returns.kpis.pctOfSales != null
                    ? Number(returns.kpis.pctOfSales).toFixed(1) + "% of gross sales"
                    : "Return line amount"
                }
              />
            </KpiLink>
          </div>
          <SliceError label="Inventory" error={data && data.inventory && data.inventory.error} />

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-8">
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-m-text-muted">Top SKUs</h3>
                <Link href={hrefs.topProducts || "#"} className="text-[11px] text-m-accent">
                  Invoice top products →
                </Link>
              </div>
              <MiniTable
                empty="No billed SKUs in this product line filter."
                columns={[
                  { key: "product", label: "Product" },
                  { key: "description", label: "Description" },
                  { key: "sales", label: "Sales", format: "money" },
                  { key: "gp", label: "GP $", format: "money" },
                  { key: "gpPct", label: "GP%", format: "pct" },
                ]}
                rows={(products && products.rows) || []}
                filling={filling}
              />
              <SliceError label="Top products" error={data && data.products && data.products.error} />
            </div>
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-m-text-muted">Top customers</h3>
                <Link href={hrefs.invoices || "#"} className="text-[11px] text-m-accent">
                  Invoice dash →
                </Link>
              </div>
              <MiniTable
                empty="No customers billed this product line in the filter."
                columns={[
                  { key: "name", label: "Customer" },
                  { key: "sales", label: "YTD $", format: "money" },
                  { key: "gp", label: "GP $", format: "money" },
                  { key: "gpPct", label: "GP%", format: "pct" },
                  { key: "growthPct", label: "YoY", format: "pct" },
                ]}
                rows={(customers && customers.rows) || []}
                filling={filling}
              />
              <SliceError label="Top customers" error={data && data.customers && data.customers.error} />
            </div>
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-m-text-muted">Margin signals</h3>
                <Link href={hrefs.margin || "#"} className="text-[11px] text-m-accent">
                  Margin Report →
                </Link>
              </div>
              <MiniTable
                empty="No GP$ drops flagged for this product line."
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
                <h3 className="text-sm font-medium text-m-text-muted">Recent line invoices</h3>
                <Link href={hrefs.invoiceDetail || hrefs.invoices || "#"} className="text-[11px] text-m-accent">
                  Open invoice raw data →
                </Link>
              </div>
              <MiniTable
                empty="No invoice lines in this product line filter."
                columns={[
                  { key: "invoiceNum", label: "Invoice #" },
                  { key: "invDate", label: "Date", format: "date" },
                  { key: "prod", label: "Product" },
                  { key: "lineExt", label: "Line Amount", format: "money" },
                  { key: "vendor", label: "Vendor" },
                ]}
                rows={(invoices && invoices.recent) || []}
                filling={filling}
              />
              <SliceError label="Invoices" error={data && data.invoices && data.invoices.error} />
            </div>
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-m-text-muted">Short / at-risk SKUs</h3>
                <Link href={hrefs.shorts || "#"} className="text-[11px] text-m-accent">
                  Inventory shorts →
                </Link>
              </div>
              <MiniTable
                empty="No shorts on this product line in the current snapshot."
                columns={[
                  { key: "prod", label: "Product" },
                  { key: "rank", label: "Rank" },
                  { key: "shortQty", label: "Short qty" },
                  { key: "shortValue", label: "Short $", format: "money" },
                  { key: "weeksCover", label: "Weeks cover" },
                ]}
                rows={(shorts && shorts.worst) || []}
                filling={filling}
              />
              <SliceError label="Shorts" error={data && data.shorts && data.shorts.error} />
            </div>
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-m-text-muted">Low GMROI SKUs</h3>
                <Link href={hrefs.gmroi || "#"} className="text-[11px] text-m-accent">
                  Inventory GMROI →
                </Link>
              </div>
              <MiniTable
                empty="No GMROI rows for this product line."
                columns={[
                  { key: "prod", label: "Product" },
                  { key: "gmroi", label: "GMROI" },
                  { key: "turns", label: "Turns" },
                  { key: "value", label: "Stock $", format: "money" },
                  { key: "revenue12w", label: "12w sales", format: "money" },
                ]}
                rows={(gmroi && gmroi.lowGmroi) || []}
                filling={filling}
              />
              <SliceError label="GMROI" error={data && data.gmroi && data.gmroi.error} />
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
