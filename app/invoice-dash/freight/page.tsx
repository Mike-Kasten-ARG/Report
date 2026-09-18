"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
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
  parseFreightCompare,
  parseFreightView,
  type FreightCustomerRow,
  type FreightEaterRow,
  type FreightHouse,
  type FreightShipViaRow,
  type FreightSlice,
} from "../../lib/invoiceDashFreight";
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

function pts(n: unknown) {
  const value = Number(n);
  if (n == null || Number.isNaN(value)) return "0.00 pts";
  return value.toFixed(2) + " pts";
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
  const pct = Math.round(((current - prior) / Math.abs(prior)) * 1000) / 10;
  return {
    text: (pct >= 0 ? "+" : "") + pct + "% vs " + vsLabel,
    up: current >= prior,
  };
}

function EmptyFreight({ title }: { title: string }) {
  return (
    <p className="text-sm text-m-text-muted px-1">
      {title} No under-recovered freight in this window. Freight cost is often blank on the invoice
      header — house totals still show billed vs cost.
    </p>
  );
}

function DamageTooltip({ active, payload, label }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  return (
    <div className="bg-m-dark border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{label}</p>
      <p className="text-red-400">Damage: {compactMoney(Number(row.damage) || 0)}</p>
      <p className="text-m-text-muted">Billed: {compactMoney(Number(row.freightBilled) || 0)}</p>
      <p className="text-m-text-muted">Cost: {compactMoney(Number(row.freightCost) || 0)}</p>
      <p className="text-green-400">GP$: {compactMoney(Number(row.gp) || 0)}</p>
    </div>
  );
}

function RankedDamage({
  rows,
  yWidth,
  onSelect,
}: {
  rows: { label: string; damage: number; freightBilled: number; freightCost: number; gp: number }[];
  yWidth: number;
  onSelect: (row: any) => void;
}) {
  if (!rows.length) return <EmptyFreight title="" />;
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
          <Tooltip content={<DamageTooltip />} cursor={{ fill: "rgba(194,24,91,0.12)" }} />
          <Bar dataKey="damage" name="Damage $" fill="#ef4444" radius={[0, 4, 4, 0]} cursor="pointer" />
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
  house: FreightHouse;
  currentLabel: string;
  priorLabel: string;
}) {
  const rows: { label: string; current: string; prior: string; delta: string; raw: number }[] = [
    {
      label: "Freight billed",
      current: money(house.current.freightBilled),
      prior: money(house.prior.freightBilled),
      delta: signedMoney(house.delta.freightBilled),
      raw: house.delta.freightBilled,
    },
    {
      label: "Freight cost",
      current: money(house.current.freightCost),
      prior: money(house.prior.freightCost),
      delta: signedMoney(house.delta.freightCost),
      raw: house.delta.freightCost,
    },
    {
      label: "Under-recovery",
      current: money(house.current.underRecovery),
      prior: money(house.prior.underRecovery),
      delta: signedMoney(house.delta.underRecovery),
      raw: house.delta.underRecovery,
    },
    {
      label: "Freight GP$",
      current: money(house.current.freightGp),
      prior: money(house.prior.freightGp),
      delta: signedMoney(house.delta.freightGp),
      raw: -house.delta.freightGp,
    },
    {
      label: "Freight GP pts",
      current: pts(house.current.freightGpPts),
      prior: pts(house.prior.freightGpPts),
      delta: signedPts(house.delta.freightGpPts),
      raw: -house.delta.freightGpPts,
    },
    {
      label: "Invoice GP$",
      current: money(house.current.gp),
      prior: money(house.prior.gp),
      delta: signedMoney(house.delta.gp),
      raw: -house.delta.gp,
    },
    {
      label: "Merchandise $",
      current: money(house.current.sales),
      prior: money(house.prior.sales),
      delta: signedMoney(house.delta.sales),
      raw: 0,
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

export default function InvoiceFreightPage() {
  const query = useInvoiceQuery();
  const { go } = useDrillMenu();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const view = parseFreightView(searchParams.get("view"));
  const compare = parseFreightCompare(searchParams.get("compare"));
  const [house, setHouse] = useState<FreightHouse | null>(null);
  const [eaters, setEaters] = useState<FreightEaterRow[]>([]);
  const [customers, setCustomers] = useState<FreightCustomerRow[]>([]);
  const [shipVia, setShipVia] = useState<FreightShipViaRow[]>([]);
  const [windows, setWindows] = useState<{ currentLabel?: string; priorLabel?: string; vsLabel?: string } | null>(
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
      fetch("/api/invoice/freight" + query.suffix + join + "compare=" + compare, { signal: ac.signal })
        .then(function (r) {
          return r.json();
        })
        .then(function (d) {
          if (ac.signal.aborted) return;
          if (d && d.error) {
            setError(d.error);
            setHouse(null);
            setEaters([]);
            setCustomers([]);
            setShipVia([]);
            setWindows(null);
            setLoading(false);
            return;
          }
          setHouse(d.house || null);
          setEaters(Array.isArray(d.eaters) ? d.eaters : []);
          setCustomers(Array.isArray(d.customers) ? d.customers : []);
          setShipVia(Array.isArray(d.shipVia) ? d.shipVia : []);
          setWindows(d.windows || null);
          setLoading(false);
        })
        .catch(function (err) {
          if (err && err.name === "AbortError") return;
          setError(err && err.message ? err.message : "Failed to load freight");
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
        <h1 className="text-2xl font-bold text-white mb-6">Freight</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );

  const current = house ? house.current : ({} as FreightSlice);
  const prior = house ? house.prior : ({} as FreightSlice);
  const vsLabel = windows?.vsLabel || (compare === "yoy" ? "LYTD" : "MoM");
  const billedTrend = trendFor(current.freightBilled || 0, prior.freightBilled || 0, vsLabel);
  const costTrend = trendFor(current.freightCost || 0, prior.freightCost || 0, vsLabel);
  const damageTrend = trendFor(current.underRecovery || 0, prior.underRecovery || 0, vsLabel);
  const freightGpTrend = trendFor(current.freightGp || 0, prior.freightGp || 0, vsLabel);
  const ptsTrend = {
    text: signedPts((house && house.delta.freightGpPts) || 0) + " vs " + vsLabel,
    up: ((house && house.delta.freightGpPts) || 0) >= 0,
  };

  const eaterBars = eaters.slice(0, 12).map(function (row) {
    return { ...row, label: clip(row.invoice, 14) };
  });
  const customerBars = customers.slice(0, 12).map(function (row) {
    return { ...row, label: clip(row.name, 22) };
  });
  const shipBars = shipVia.slice(0, 12).map(function (row) {
    return { ...row, label: clip(row.shipVia, 18) };
  });

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-2">Freight</h1>
      <p className="text-sm text-m-text-muted mb-6">
        Damage $ is under-recovered freight (cost − billed, never below $0). Dollars stay live; Demo
        Mode only overlays names. Window: {windows?.currentLabel || "this period"} vs{" "}
        {windows?.priorLabel || "prior"}.
      </p>

      <div className="flex flex-wrap gap-2 mb-4">
        <Pill active={view === "eaters"} label="Freight eater" onClick={() => setParam("view", "eaters")} />
        <Pill
          active={view === "customers"}
          label="Customer freight eater"
          onClick={() => setParam("view", "customers")}
        />
        <Pill
          active={view === "house"}
          label="Overall GP changes by freight"
          onClick={() => setParam("view", "house")}
        />
      </div>
      <div className="flex flex-wrap gap-2 mb-8">
        <Pill active={compare === "mom"} label="MoM" onClick={() => setParam("compare", "mom")} />
        <Pill active={compare === "yoy"} label="YoY" onClick={() => setParam("compare", "yoy")} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
        <KPICard
          title="Under-recovery"
          value={money(current.underRecovery)}
          trend={damageTrend.text}
          trendUp={(current.underRecovery || 0) <= (prior.underRecovery || 0)}
          subtitle="Freight cost not billed back"
          valueClassName={(current.underRecovery || 0) > 0 ? "text-red-400" : undefined}
        />
        <KPICard title="Freight billed" value={money(current.freightBilled)} trend={billedTrend.text} trendUp={billedTrend.up} />
        <KPICard
          title="Freight cost"
          value={money(current.freightCost)}
          trend={costTrend.text}
          trendUp={(current.freightCost || 0) <= (prior.freightCost || 0)}
        />
        <KPICard
          title="Freight GP$"
          value={money(current.freightGp)}
          trend={freightGpTrend.text}
          trendUp={freightGpTrend.up}
          subtitle="Billed − cost"
        />
        <KPICard
          title="Freight GP pts"
          value={pts(current.freightGpPts)}
          trend={ptsTrend.text}
          trendUp={ptsTrend.up}
          subtitle={(current.invoicesWithCost || 0).toLocaleString("en-US") + " invoices with cost"}
        />
      </div>

      {view === "eaters" ? (
        <div>
          <h2 className="text-2xl font-bold text-white mb-6">Freight eater</h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
            <ChartContainer title="Worst invoices by damage $">
              <RankedDamage
                rows={eaterBars}
                yWidth={118}
                onSelect={function (row) {
                  if (row && row.invoice) go({ metric: "invoices", invoice: row.invoice });
                }}
              />
            </ChartContainer>
            <ChartContainer title="Worst ship via by damage $">
              <RankedDamage
                rows={shipBars}
                yWidth={148}
                onSelect={function (row) {
                  if (row && row.shipVia) go({ metric: "invoices", shipVia: row.shipVia });
                }}
              />
            </ChartContainer>
          </div>
          <div className="bg-m-card rounded-lg p-5 border border-m-border mb-8">
            <h3 className="text-sm font-medium text-m-text-muted mb-4">Invoice grain · ranked by damage $</h3>
            {eaters.length ? (
              <DataTable
                columns={[
                  { key: "invoice", label: "Invoice" },
                  { key: "invDate", label: "Date" },
                  { key: "name", label: "Customer" },
                  { key: "shipVia", label: "Ship Via" },
                  { key: "salesman", label: "Salesman" },
                  { key: "freightBilled", label: "Billed", format: (v: number) => money(v) },
                  { key: "freightCost", label: "Cost", format: (v: number) => money(v) },
                  { key: "damage", label: "Damage $", format: (v: number) => money(v) },
                  { key: "gp", label: "GP$", format: (v: number) => money(v) },
                  { key: "sales", label: "Sales", format: (v: number) => money(v) },
                ]}
                data={eaters}
                drilldown={(row) => ({ metric: "invoices", invoice: row.invoice })}
              />
            ) : (
              <EmptyFreight title="" />
            )}
          </div>
        </div>
      ) : null}

      {view === "customers" ? (
        <div>
          <h2 className="text-2xl font-bold text-white mb-6">Customer freight eater</h2>
          <ChartContainer title="Worst customers by damage $">
            <RankedDamage
              rows={customerBars}
              yWidth={168}
              onSelect={function (row) {
                if (row && row.cust) go({ metric: "invoices", cust: row.cust });
              }}
            />
          </ChartContainer>
          <div className="bg-m-card rounded-lg p-5 border border-m-border mt-8">
            <h3 className="text-sm font-medium text-m-text-muted mb-4">Customer grain · ranked by damage $</h3>
            {customers.length ? (
              <DataTable
                columns={[
                  { key: "name", label: "Customer" },
                  { key: "cust", label: "Account #" },
                  { key: "invoices", label: "Invoices" },
                  { key: "freightBilled", label: "Billed", format: (v: number) => money(v) },
                  { key: "freightCost", label: "Cost", format: (v: number) => money(v) },
                  { key: "damage", label: "Damage $", format: (v: number) => money(v) },
                  { key: "gp", label: "GP$", format: (v: number) => money(v) },
                  { key: "sales", label: "Sales", format: (v: number) => money(v) },
                ]}
                data={customers}
                drilldown={(row) => ({ metric: "invoices", cust: row.cust })}
              />
            ) : (
              <EmptyFreight title="" />
            )}
          </div>
        </div>
      ) : null}

      {view === "house" ? (
        <div>
          <h2 className="text-2xl font-bold text-white mb-6">Overall GP changes by freight</h2>
          <ChartContainer title={"House freight vs " + vsLabel}>
            {house ? (
              <HouseTable
                house={house}
                currentLabel={windows?.currentLabel || "Period"}
                priorLabel={windows?.priorLabel || "Prior"}
              />
            ) : (
              <p className="text-sm text-m-text-muted">No house freight totals for this filter.</p>
            )}
          </ChartContainer>
          <p className="text-xs text-m-text-muted mt-4">
            Freight GP$ is billed minus cost. Freight GP pts is that dollars ÷ merchandise $.
            Under-recovery is the GP$ freight ate (cost above billed). Red change means more damage
            or less freight GP.
          </p>
        </div>
      ) : null}
    </div>
  );
}
