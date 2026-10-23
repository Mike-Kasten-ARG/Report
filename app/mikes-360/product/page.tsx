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
import { reconcileProductStockWarning } from "../../lib/mikes360/productBrief";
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
import { formatDate } from "../../lib/format/display";
import { tenantQualifiedSku } from "../../lib/mikes360/productDrillHref";
import { parseProductFilter } from "../../lib/productFilter";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function ratioLabel(value: any, infinite: any) {
  if (infinite) return "∞";
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return Number(value).toFixed(1);
}

export default function Product360Page() {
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
  const parsedProduct = parseProductFilter(searchParams);
  const productToken = searchParams.get("product") || searchParams.get("prod") || "";
  const productSku = parsedProduct.product || "";

  const setProduct = useCallback(
    function (next: string) {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("prod");
      if (!next) params.delete("product");
      else {
        const current = parseProductFilter(searchParams);
        const tenantTag =
          current.productTenant ||
          (session && session.user && session.user.tenantCompanyTag) ||
          "";
        params.set("product", tenantQualifiedSku({ tenant: tenantTag }, next));
      }
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams, session]
  );

  const suffix = useMemo(
    function () {
      const params = new URLSearchParams();
      if (query.year) params.set("year", query.year);
      if (query.month) params.set("month", query.month);
      if (query.salesman) params.set("salesman", query.salesman);
      if (query.branch) params.set("branch", query.branch);
      if (query.productLine) params.set("productLine", query.productLine);
      if (query.priceGroup) params.set("priceGroup", query.priceGroup);
      if (productToken) params.set("product", productToken);
      return withSkipNarrative(querySuffix(params, query.tenantId));
    },
    [query.year, query.month, query.salesman, query.branch, query.productLine, query.priceGroup, query.tenantId, productToken]
  );
  const { data, loading, error, filling, fromCache, cachedAt, fetchedAt } = use360Load(
    "/api/mikes-360/product" + suffix
  );

  const identity =
    (data && data.identity) ||
    (productSku
      ? { product: productSku, name: productSku, productLine: "", priceGroup: "", vendor: "", letter: "", letterLabel: "" }
      : null);
  const sales = data && data.sales;
  const hrefs = (data && data.hrefs) || {};
  const invoices = data && data.invoices && data.invoices.data;
  const inventory = data && data.inventory && data.inventory.data;
  const orders = data && data.orders && data.orders.data;
  const returns = data && data.returns && data.returns.data;
  const customers = data && data.customers && data.customers.data;
  const invKpis = (inventory && inventory.kpis) || {};
  const stockOnHand =
    inventory && inventory.kpis && inventory.kpis.totalOnHand != null ? Number(inventory.kpis.totalOnHand) : null;
  const brief = useMemo(
    function () {
      return reconcileProductStockWarning(data && data.mikeBrief, {
        onHand: stockOnHand,
        ytd: Number(sales && sales.ytd) || 0,
        inventoryHref: hrefs.inventory || "",
        product: identity ? identity.product || identity.name : "",
        hrefs: hrefs,
      });
    },
    [data, stockOnHand, sales, hrefs, identity]
  );
  const compare = [
    { name: "Sales", thisSpan: (sales && sales.ytd) || 0, priorSpan: (sales && sales.lytd) || 0 },
    { name: "GP", thisSpan: (sales && sales.gp) || 0, priorSpan: (sales && sales.gpLy) || 0 },
  ];
  const chooserOptions = ((data && data.products) || []).map(function (row: any) {
    const sku = row.product || row.id || "";
    const name = row.name || sku;
    return {
      id: sku,
      name: name,
      sub: name !== sku ? sku : row.productLine || "",
    };
  });

  return (
    <div>
      <Mikes360Header
        title="Product 360"
        blurb="Invoices, margin, inventory, shorts, returns, and open orders for this SKU."
        filterLine={
          (query.year ? query.year : "Last 3 years") +
          (query.month ? " · month " + query.month : "") +
          (query.salesman ? " · " + query.salesman : " · All salesmen") +
          (query.branch ? " · branch " + query.branch : " · All branches") +
          (query.productLine ? " · line " + query.productLine : " · All product lines") +
          (query.priceGroup ? " · price group " + query.priceGroup : " · All price groups")
        }
      />

      <div className="mb-6">
        <EntityChooser
          label="Product / SKU"
          placeholder="Search product number or description"
          emptyLabel="No matching products"
          noneLabel="Choose a product to open the 360"
          options={chooserOptions}
          value={(identity && identity.product) || productSku}
          selectedName={identity && (identity.name || identity.product)}
          onChange={setProduct}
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
      {error && !data ? <Mikes360Error title="Product 360" error={error} /> : null}
      {loading && !data ? <Mikes360Loading /> : null}
      {!identity && !loading ? (
        <p className="text-m-text-muted">Choose a product to open the 360.</p>
      ) : identity && data ? (
        <>
          <AskMikeSummary
            name={identity.name || identity.product}
            letter={identity.letter}
            score={null}
            scoreHref={hrefs.inventory || "/inventory-dash/overview"}
            scoreTitle="Open Inventory Dash"
            prompt={"How healthy is " + (identity.name || identity.product) + ", and what should I do next?"}
            brief={brief}
            sources={(data && data.sources) || []}
            mikeSource={data && data.mikeSource}
            canAskMike={canAskMike}
            entityWord="product"
          />

          <Mikes360Identity
            title={identity.name || identity.product}
            subtitle={
              "SKU " +
              identity.product +
              (identity.productLine ? " · Line " + identity.productLine : "") +
              (identity.priceGroup ? " · Price group " + identity.priceGroup : "") +
              (identity.vendor ? " · " + identity.vendor : "")
            }
            note={identity.letterLabel || undefined}
            links={[
              { href: hrefs.invoices, label: "Invoices" },
              { href: hrefs.margin, label: "Margin" },
              { href: hrefs.inventory, label: "Inventory" },
              { href: hrefs.gmroi, label: "GMROI / turns" },
              { href: hrefs.shorts, label: "Shorts" },
              { href: hrefs.returns, label: "Returns" },
            ].filter(function (link) {
              return !!link.href;
            })}
          />

          <h2 className="text-sm font-medium text-m-text-muted uppercase tracking-wide mb-3">Sales &amp; GP</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <KpiLink href={hrefs.invoices || "/invoice-dash/drilldown"}>
              <KPICard
                title="YTD sales"
                value={money(sales && sales.ytd)}
                trend={trendText(sales && sales.growthPct, sales && sales.vsLabel ? sales.vsLabel : "LYTD")}
                trendUp={!sales || sales.growthPct == null || sales.growthPct >= 0}
                subtitle={sales && sales.invoices ? sales.invoices + " invoices" : "Invoice line amount"}
              />
            </KpiLink>
            <KpiLink href={hrefs.lytdInvoices || hrefs.invoices || "/invoice-dash/drilldown"}>
              <KPICard
                title="LYTD sales"
                value={money(sales && sales.lytd)}
                subtitle={sales && sales.vsLabel ? "Same span " + sales.vsLabel : "Last year to date"}
              />
            </KpiLink>
            <KpiLink href={hrefs.margin || "/invoice-dash/margin"}>
              <KPICard
                title="YTD GP"
                value={money(sales && sales.gp)}
                subtitle={sales && sales.gpPct != null ? sales.gpPct.toFixed(1) + "% of sales" : "Gross profit $"}
              />
            </KpiLink>
            <KpiLink href={hrefs.topProducts || "/invoice-dash/top-products"}>
              <KPICard
                title="Units YTD"
                value={sales && sales.units != null ? String(Math.round(Number(sales.units) || 0)) : "—"}
                subtitle={sales && sales.customers != null ? sales.customers + " customers" : "Shipped qty"}
              />
            </KpiLink>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-8">
            <ChartContainer title="YTD vs LYTD">
              <p className="text-[10px] text-m-text-muted mb-2">Invoice line merchandise and GP$ for this SKU — this span vs last year.</p>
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
              <p className="text-[10px] text-m-text-muted mb-2">Invoice line amount by month for this SKU in the current window.</p>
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
            </ChartContainer>
          </div>

          <h2 className="text-sm font-medium text-m-text-muted uppercase tracking-wide mb-3">Inventory &amp; margin</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            <KpiLink href={hrefs.inventory || "/inventory-dash/overview"}>
              <KPICard
                title="Stock value"
                value={money(invKpis.totalValue)}
                subtitle={invKpis.totalOnHand != null ? Math.round(Number(invKpis.totalOnHand) || 0) + " on hand" : "Inventory snapshot"}
              />
            </KpiLink>
            <KpiLink href={hrefs.gmroi || "/inventory-dash/gmroi"}>
              <KPICard
                title="GMROI"
                value={ratioLabel(invKpis.gmroi, invKpis.gmroiInfinite)}
                subtitle={
                  "Turns " +
                  ratioLabel(invKpis.turns, invKpis.turnsInfinite) +
                  (inventory && inventory.asOf ? " · as of " + formatDate(inventory.asOf) : "")
                }
              />
            </KpiLink>
            <KpiLink href={hrefs.shorts || "/inventory-dash/shorts"}>
              <KPICard
                title="Short $"
                value={money(invKpis.shortValue)}
                subtitle={invKpis.shortQty ? Math.round(Number(invKpis.shortQty) || 0) + " units vs 4-week cover" : "Inventory shorts"}
              />
            </KpiLink>
            <KpiLink href={hrefs.returns || "/returns-dash/products"}>
              <KPICard
                title="Returns"
                value={money(returns && returns.kpis && returns.kpis.returnSales)}
                subtitle={
                  returns && returns.kpis && returns.kpis.pctOfSales != null
                    ? (Number(returns.kpis.pctOfSales) * 100).toFixed(1) + "% of billed"
                    : "Return line amount"
                }
              />
            </KpiLink>
          </div>
          <SliceError label="Inventory" error={data && data.inventory && data.inventory.error} />

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-8">
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-m-text-muted">Top customers</h3>
                <Link href={hrefs.invoices || "#"} className="text-[11px] text-m-accent">
                  Invoice lines →
                </Link>
              </div>
              <MiniTable
                empty="No customers billed this SKU in this window."
                columns={[
                  { key: "name", label: "Customer" },
                  { key: "sales", label: "YTD $", format: "money" },
                  { key: "gp", label: "GP $", format: "money" },
                  { key: "gpPct", label: "GP%", format: "pct" },
                ]}
                rows={(customers && customers.rows) || []}
                filling={filling}
              />
              <SliceError label="Customers" error={data && data.customers && data.customers.error} />
            </div>
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-m-text-muted">Stock by warehouse</h3>
                <Link href={hrefs.inventory || "#"} className="text-[11px] text-m-accent">
                  Inventory overview →
                </Link>
              </div>
              <MiniTable
                empty="No inventory rows for this SKU."
                columns={[
                  { key: "label", label: "Warehouse" },
                  { key: "value", label: "Stock $", format: "money" },
                ]}
                rows={(inventory && inventory.warehouses) || []}
                filling={filling}
              />
            </div>
            <div className="bg-m-card rounded-lg border border-m-border p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-m-text-muted">Recent invoices</h3>
                <Link href={hrefs.invoices || "#"} className="text-[11px] text-m-accent">
                  Open invoice lines →
                </Link>
              </div>
              <MiniTable
                empty="No invoices in this filter."
                columns={[
                  { key: "invoiceNum", label: "Invoice #" },
                  { key: "invDate", label: "Date", format: "date" },
                  { key: "qty", label: "Qty" },
                  { key: "lineExt", label: "Line Amount", format: "money" },
                  { key: "salesman", label: "Salesman" },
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
                empty="No open order lines for this SKU."
                columns={[
                  { key: "orderNum", label: "Order #" },
                  { key: "ordDate", label: "Date", format: "date" },
                  { key: "customer", label: "Customer" },
                  { key: "qtyOpen", label: "Qty open" },
                  { key: "openMdse", label: "Open $", format: "money" },
                ]}
                rows={(orders && orders.recent) || []}
                filling={filling}
              />
              <SliceError label="Orders" error={data && data.orders && data.orders.error} />
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
