"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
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
import ChartContainer from "../../components/ChartContainer";
import DataTable from "../../components/DataTable";
import KPICard from "../../components/KPICard";
import { useDrillMenu } from "../../components/ContextMenu";
import {
  parseMarginLeakCompare,
  parseMarginLeakView,
  type MarginLeakCustomerRow,
  type MarginLeakHouse,
  type MarginLeakInvoiceRow,
  type MarginLeakSlice,
} from "../../lib/invoiceDashMarginLeak";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function money(n: unknown) {
  if (n == null || n === "") return "$0.00";
  const value = Number(n);
  if (Number.isNaN(value)) return "$0.00";
  return "$" + value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function compactMoney(n: number) {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000000) return sign + "$" + (abs / 1000000).toFixed(1) + "M";
  if (abs >= 1000) return sign + "$" + (abs / 1000).toFixed(1) + "K";
  return sign + "$" + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function pct(n: unknown) {
  const value = Number(n);
  if (n == null || Number.isNaN(value)) return "0.00%";
  return value.toFixed(2) + "%";
}

function signedMoney(n: number) {
  const value = Number(n) || 0;
  const formatted = money(Math.abs(value));
  if (value > 0) return "+" + formatted;
  if (value < 0) return "-" + formatted;
  return formatted;
}

function signedPts(n: number) {
  const value = Number(n) || 0;
  const text = Math.abs(value).toFixed(2) + " pts";
  if (value > 0) return "+" + text;
  if (value < 0) return "-" + text;
  return text;
}

function clip(text: string, n: number) {
  const value = String(text || "");
  if (value.length <= n) return value;
  return value.slice(0, n - 1) + "…";
}

function Pill({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        "px-3 py-1.5 rounded text-sm border transition-colors " +
        (active
          ? "bg-m-accent text-m-on-accent border-m-accent"
          : "bg-m-card text-m-text border-m-border hover:text-white hover:border-m-accent/50")
      }
    >
      {label}
    </button>
  );
}

function trendFor(current: number, prior: number, vsLabel: string) {
  if (!prior) return { text: undefined as string | undefined, up: undefined as boolean | undefined };
  const pctChange = Math.round(((current - prior) / Math.abs(prior)) * 1000) / 10;
  return {
    text: (pctChange >= 0 ? "+" : "") + pctChange + "% vs " + vsLabel,
    up: current >= prior,
  };
}

function EmptyLeak({ title }: { title: string }) {
  return (
    <p className="text-sm text-m-text-muted px-1">
      {title} No freight, misc-credit, or below-house GP$ leak in this window. Freight cost is often
      blank — that component stays $0 instead of being invented.
    </p>
  );
}

function LeakTooltip({ active, payload, label }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  return (
    <div className="bg-m-dark border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{label}</p>
      <p className="text-red-400">Total: {compactMoney(Number(row.totalDamage) || 0)}</p>
      <p className="text-orange-300">Freight: {compactMoney(Number(row.freightLeak) || 0)}</p>
      <p className="text-amber-300">Discount / misc: {compactMoney(Number(row.discountLeak) || 0)}</p>
      <p className="text-rose-300">Cost shortfall: {compactMoney(Number(row.costLeak) || 0)}</p>
      <p className="text-green-400">GP$: {compactMoney(Number(row.gp) || 0)}</p>
    </div>
  );
}

function RankedLeak({
  rows,
  yWidth,
  onSelect,
}: {
  rows: {
    label: string;
    totalDamage: number;
    freightLeak: number;
    discountLeak: number;
    costLeak: number;
    gp: number;
  }[];
  yWidth: number;
  onSelect: (row: any) => void;
}) {
  if (!rows.length) return <EmptyLeak title="" />;
  return (
    <div style={{ height: Math.max(280, rows.length * 36) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={rows}
          layout="vertical"
          margin={{ top: 4, right: 24, left: 8, bottom: 4 }}
          onClick={(e: any) => {
            const row = e && e.activePayload && e.activePayload[0] ? e.activePayload[0].payload : null;
            if (row) onSelect(row);
          }}
        >
          <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
          <XAxis type="number" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
          <YAxis type="category" dataKey="label" tick={TICK} width={yWidth} interval={0} />
          <Tooltip content={<LeakTooltip />} cursor={{ fill: "rgba(194,24,91,0.12)" }} />
          <Legend wrapperStyle={{ fontSize: 11, color: "#9e8fb8" }} />
          <Bar dataKey="freightLeak" name="Freight" stackId="leak" fill="#f97316" cursor="pointer" />
          <Bar dataKey="discountLeak" name="Discount / misc" stackId="leak" fill="#fbbf24" cursor="pointer" />
          <Bar dataKey="costLeak" name="Cost shortfall" stackId="leak" fill="#fb7185" radius={[0, 4, 4, 0]} cursor="pointer" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function HouseTable({
  house,
  currentLabel,
  priorLabel,
}: {
  house: MarginLeakHouse;
  currentLabel: string;
  priorLabel: string;
}) {
  const rows: { label: string; current: string; prior: string; delta: string; raw: number }[] = [
    {
      label: "Total damage",
      current: money(house.current.totalDamage),
      prior: money(house.prior.totalDamage),
      delta: signedMoney(house.delta.totalDamage),
      raw: house.delta.totalDamage,
    },
    {
      label: "Freight leak",
      current: money(house.current.freightLeak),
      prior: money(house.prior.freightLeak),
      delta: signedMoney(house.delta.freightLeak),
      raw: house.delta.freightLeak,
    },
    {
      label: "Discount / misc",
      current: money(house.current.discountLeak),
      prior: money(house.prior.discountLeak),
      delta: signedMoney(house.delta.discountLeak),
      raw: house.delta.discountLeak,
    },
    {
      label: "Cost shortfall",
      current: money(house.current.costLeak),
      prior: money(house.prior.costLeak),
      delta: signedMoney(house.delta.costLeak),
      raw: house.delta.costLeak,
    },
    {
      label: "Merchandise $",
      current: money(house.current.sales),
      prior: money(house.prior.sales),
      delta: signedMoney(house.delta.sales),
      raw: 0,
    },
    {
      label: "Invoice cost",
      current: money(house.current.cost),
      prior: money(house.prior.cost),
      delta: signedMoney(house.delta.cost),
      raw: house.delta.cost,
    },
    {
      label: "Merchandise GP$",
      current: money(house.current.gp),
      prior: money(house.prior.gp),
      delta: signedMoney(house.delta.gp),
      raw: -house.delta.gp,
    },
    {
      label: "House GP%",
      current: pct(house.current.houseGpPct),
      prior: pct(house.prior.houseGpPct),
      delta: signedPts(house.delta.houseGpPct),
      raw: -house.delta.houseGpPct,
    },
  ];
  return (
    <div className="overflow-x-auto table-scroll">
      <table className="w-full text-sm min-w-[36rem]">
        <thead>
          <tr className="border-b border-m-border">
            <th className="px-3 py-2 text-left text-m-text-muted font-medium">Metric</th>
            <th className="px-3 py-2 text-right text-m-text-muted font-medium">{currentLabel}</th>
            <th className="px-3 py-2 text-right text-m-text-muted font-medium">{priorLabel}</th>
            <th className="px-3 py-2 text-right text-m-text-muted font-medium">Change</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(function (row) {
            const tone = row.raw > 0 ? "text-red-400" : row.raw < 0 ? "text-green-400" : "text-m-text";
            return (
              <tr key={row.label} className="border-b border-m-border/50">
                <td className="px-3 py-2 text-white">{row.label}</td>
                <td className="px-3 py-2 text-right text-white">{row.current}</td>
                <td className="px-3 py-2 text-right text-m-text">{row.prior}</td>
                <td className={"px-3 py-2 text-right " + tone}>{row.delta}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function InvoiceMarginLeakPage() {
  const query = useInvoiceQuery();
  const { go } = useDrillMenu();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const view = parseMarginLeakView(searchParams.get("view"));
  const compare = parseMarginLeakCompare(searchParams.get("compare"));
  const [house, setHouse] = useState<MarginLeakHouse | null>(null);
  const [invoices, setInvoices] = useState<MarginLeakInvoiceRow[]>([]);
  const [customers, setCustomers] = useState<MarginLeakCustomerRow[]>([]);
  const [windows, setWindows] = useState<{ currentLabel?: string; priorLabel?: string; vsLabel?: string } | null>(
    null
  );
  const [formulas, setFormulas] = useState<{ freight?: string; discount?: string; cost?: string; total?: string } | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const setParam = useCallback(
    function (key: string, value: string) {
      const params = new URLSearchParams(searchParams.toString());
      params.set(key, value);
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  useEffect(
    function () {
      const ac = new AbortController();
      setLoading(true);
      setError(null);
      const join = query.suffix ? "&" : "?";
      fetch("/api/invoice/margin-leak" + query.suffix + join + "compare=" + compare, { signal: ac.signal })
        .then(function (r) {
          return r.json();
        })
        .then(function (d) {
          if (ac.signal.aborted) return;
          if (d && d.error) {
            setError(d.error);
            setHouse(null);
            setInvoices([]);
            setCustomers([]);
            setWindows(null);
            setFormulas(null);
            setLoading(false);
            return;
          }
          setHouse(d.house || null);
          setInvoices(Array.isArray(d.invoices) ? d.invoices : []);
          setCustomers(Array.isArray(d.customers) ? d.customers : []);
          setWindows(d.windows || null);
          setFormulas(d.formulas || null);
          setLoading(false);
        })
        .catch(function (err) {
          if (err && err.name === "AbortError") return;
          setError(err && err.message ? err.message : "Failed to load margin leak");
          setLoading(false);
        });
      return function () {
        ac.abort();
      };
    },
    [query.suffix, compare]
  );

  if (loading)
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div>
      </div>
    );

  if (error)
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Margin leak</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );

  const current = house ? house.current : ({} as MarginLeakSlice);
  const prior = house ? house.prior : ({} as MarginLeakSlice);
  const vsLabel = windows?.vsLabel || (compare === "yoy" ? "LYTD" : "MoM");
  const totalTrend = trendFor(current.totalDamage || 0, prior.totalDamage || 0, vsLabel);
  const freightTrend = trendFor(current.freightLeak || 0, prior.freightLeak || 0, vsLabel);
  const discountTrend = trendFor(current.discountLeak || 0, prior.discountLeak || 0, vsLabel);
  const costTrend = trendFor(current.costLeak || 0, prior.costLeak || 0, vsLabel);

  const invoiceBars = invoices.slice(0, 12).map(function (row) {
    return { ...row, label: clip(row.invoice, 14) };
  });
  const customerBars = customers.slice(0, 12).map(function (row) {
    return { ...row, label: clip(row.name, 22) };
  });

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-2">Margin leak</h1>
      <p className="text-sm text-m-text-muted mb-4">
        Ranked dollars lost to freight, discount / misc, and cost. Dollars stay live; Demo Mode only
        overlays names. Window: {windows?.currentLabel || "this period"} vs{" "}
        {windows?.priorLabel || "prior"}.
      </p>
      <div className="bg-m-card rounded-lg p-4 border border-m-border mb-6 text-xs text-m-text-muted space-y-1.5">
        <p className="text-white text-sm font-medium">Formulas</p>
        <p>
          <span className="text-orange-300">Freight</span> —{" "}
          {formulas?.freight ||
            "GREATEST(0, freight_cost − frt). Blank freight cost → $0 — do not invent under-recovery."}
        </p>
        <p>
          <span className="text-amber-300">Discount / misc</span> —{" "}
          {formulas?.discount ||
            "GREATEST(0, −misc_chg). Header misc credit / giveaway. NTE has no disc$ column."}
        </p>
        <p>
          <span className="text-rose-300">Cost</span> —{" "}
          {formulas?.cost ||
            "GREATEST(0, mdse_amt × house GP% − gp_dollar). House GP% is this window’s merchandise mix."}
        </p>
        <p>
          <span className="text-red-400">Total</span> — {formulas?.total || "Freight + discount / misc + cost."}
        </p>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        <Pill active={view === "invoices"} label="Invoices" onClick={() => setParam("view", "invoices")} />
        <Pill active={view === "customers"} label="Customers" onClick={() => setParam("view", "customers")} />
        <Pill active={view === "house"} label="House rollup" onClick={() => setParam("view", "house")} />
      </div>
      <div className="flex flex-wrap gap-2 mb-8">
        <Pill active={compare === "mom"} label="MoM" onClick={() => setParam("compare", "mom")} />
        <Pill active={compare === "yoy"} label="YoY" onClick={() => setParam("compare", "yoy")} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
        <KPICard
          title="Total damage"
          value={money(current.totalDamage)}
          trend={totalTrend.text}
          trendUp={(current.totalDamage || 0) <= (prior.totalDamage || 0)}
          subtitle="Freight + discount + cost"
          valueClassName={(current.totalDamage || 0) > 0 ? "text-red-400" : undefined}
        />
        <KPICard
          title="Freight leak"
          value={money(current.freightLeak)}
          trend={freightTrend.text}
          trendUp={(current.freightLeak || 0) <= (prior.freightLeak || 0)}
          subtitle="Cost − billed, never below $0"
        />
        <KPICard
          title="Discount / misc"
          value={money(current.discountLeak)}
          trend={discountTrend.text}
          trendUp={(current.discountLeak || 0) <= (prior.discountLeak || 0)}
          subtitle="Header misc_chg credits"
        />
        <KPICard
          title="Cost shortfall"
          value={money(current.costLeak)}
          trend={costTrend.text}
          trendUp={(current.costLeak || 0) <= (prior.costLeak || 0)}
          subtitle={"vs house GP% " + pct(current.houseGpPct)}
        />
        <KPICard
          title="House GP%"
          value={pct(current.houseGpPct)}
          trend={signedPts((house && house.delta.houseGpPct) || 0) + " vs " + vsLabel}
          trendUp={((house && house.delta.houseGpPct) || 0) >= 0}
          subtitle={(current.invoicesWithLeak || 0).toLocaleString("en-US") + " invoices with leak"}
        />
      </div>

      {view === "invoices" ? (
        <div>
          <h2 className="text-2xl font-bold text-white mb-6">Invoices by total damage $</h2>
          <ChartContainer title="Worst invoices · stacked freight / discount / cost">
            <RankedLeak
              rows={invoiceBars}
              yWidth={118}
              onSelect={function (row) {
                if (row && row.invoice) go({ metric: "invoices", invoice: row.invoice });
              }}
            />
          </ChartContainer>
          <div className="bg-m-card rounded-lg p-5 border border-m-border mt-8 mb-8">
            <h3 className="text-sm font-medium text-m-text-muted mb-4">Invoice grain · ranked by total damage $</h3>
            {invoices.length ? (
              <DataTable
                columns={[
                  { key: "invoice", label: "Invoice" },
                  { key: "invDate", label: "Date" },
                  { key: "name", label: "Customer" },
                  { key: "salesman", label: "Salesman" },
                  { key: "freightLeak", label: "Freight", format: (v: number) => money(v) },
                  { key: "discountLeak", label: "Disc / misc", format: (v: number) => money(v) },
                  { key: "costLeak", label: "Cost", format: (v: number) => money(v) },
                  { key: "totalDamage", label: "Total $", format: (v: number) => money(v) },
                  { key: "gp", label: "GP$", format: (v: number) => money(v) },
                  { key: "gpPct", label: "GP%", format: (v: number) => pct(v) },
                  { key: "sales", label: "Sales", format: (v: number) => money(v) },
                ]}
                data={invoices}
                drilldown={(row) => ({ metric: "invoices", invoice: row.invoice })}
              />
            ) : (
              <EmptyLeak title="" />
            )}
          </div>
        </div>
      ) : null}

      {view === "customers" ? (
        <div>
          <h2 className="text-2xl font-bold text-white mb-6">Customers by total damage $</h2>
          <ChartContainer title="Worst customers · stacked freight / discount / cost">
            <RankedLeak
              rows={customerBars}
              yWidth={168}
              onSelect={function (row) {
                if (row && row.cust) go({ metric: "invoices", cust: row.cust });
              }}
            />
          </ChartContainer>
          <div className="bg-m-card rounded-lg p-5 border border-m-border mt-8">
            <h3 className="text-sm font-medium text-m-text-muted mb-4">Customer grain · ranked by total damage $</h3>
            {customers.length ? (
              <DataTable
                columns={[
                  { key: "name", label: "Customer" },
                  { key: "cust", label: "Account #" },
                  { key: "invoices", label: "Invoices" },
                  { key: "freightLeak", label: "Freight", format: (v: number) => money(v) },
                  { key: "discountLeak", label: "Disc / misc", format: (v: number) => money(v) },
                  { key: "costLeak", label: "Cost", format: (v: number) => money(v) },
                  { key: "totalDamage", label: "Total $", format: (v: number) => money(v) },
                  { key: "gp", label: "GP$", format: (v: number) => money(v) },
                  { key: "gpPct", label: "GP%", format: (v: number) => pct(v) },
                  { key: "sales", label: "Sales", format: (v: number) => money(v) },
                ]}
                data={customers}
                drilldown={(row) => ({ metric: "invoices", cust: row.cust })}
              />
            ) : (
              <EmptyLeak title="" />
            )}
          </div>
        </div>
      ) : null}

      {view === "house" ? (
        <div>
          <h2 className="text-2xl font-bold text-white mb-6">House rollup</h2>
          <ChartContainer title={"House margin leak vs " + vsLabel}>
            {house ? (
              <HouseTable
                house={house}
                currentLabel={windows?.currentLabel || "Period"}
                priorLabel={windows?.priorLabel || "Prior"}
              />
            ) : (
              <p className="text-sm text-m-text-muted">No house leak totals for this filter.</p>
            )}
          </ChartContainer>
          <p className="text-xs text-m-text-muted mt-4">
            Cost shortfall is the sum of invoices below this window’s house merchandise GP%. Red
            change means more damage. Freight still matches Invoice Freight (cost − billed, blank
            cost = $0). Discount is header misc credit only — not UNIT.PR vs NET.PRICE.
          </p>
        </div>
      ) : null}
    </div>
  );
}
