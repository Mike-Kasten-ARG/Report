"use client";

/**
 * Master-only usage-by-tenant report UI.
 * Lives under Coder 1 Ask Mike Admin chrome — do not copy that shell.
 *   import UsageByTenantReport from "../components/admin/UsageByTenantReport";
 */
import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "../ChartContainer";
import { UiEmpty, UiError, UiLoading } from "../UiStates";
import {
  USAGE_DAYS_OPTIONS,
  USAGE_METRIC_COLUMNS,
  USAGE_PRODUCT_IDS,
  USAGE_PRODUCT_LABELS,
  USAGE_REPORT_API,
  clampUsageDays,
  formatUsageResetLabel,
  parseUsageProduct,
  type UsageDays,
  type UsageProductId,
  type UsageReport,
} from "../../lib/admin/usage";

const RESET_LABEL = formatUsageResetLabel();

const ACCENT = "#1E90FF";
const ACCENT_2 = "#00D4C8";
const TICK = { fill: "#8aa8c4", fontSize: 11 };
const GRID = "#1e3348";

function fmtWhen(value: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString();
}

function fmtDay(value: string) {
  if (!value || value.length < 10) return value;
  return value.slice(5);
}

export default function UsageByTenantReport() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname() || "/admin/usage";
  const product = parseUsageProduct(searchParams.get("product"));
  const days = clampUsageDays(searchParams.get("days"));
  const [data, setData] = useState<UsageReport | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  function setQuery(next: { product?: UsageProductId; days?: UsageDays }) {
    const params = new URLSearchParams(searchParams.toString());
    const nextProduct = next.product || product;
    const nextDays = next.days != null ? next.days : days;
    if (nextProduct === "bi") params.delete("product");
    else params.set("product", nextProduct);
    if (nextDays === 30) params.delete("days");
    else params.set("days", String(nextDays));
    const qs = params.toString();
    router.replace(pathname + (qs ? "?" + qs : ""));
  }

  useEffect(
    function () {
      let cancelled = false;
      setLoading(true);
      setError("");
      fetch(USAGE_REPORT_API + "?product=" + encodeURIComponent(product) + "&days=" + encodeURIComponent(String(days)))
        .then(function (res) {
          return res.json().then(function (body) {
            return { ok: res.ok, body: body };
          });
        })
        .then(function (out) {
          if (cancelled) return;
          if (!out.ok) throw new Error(out.body && out.body.error ? String(out.body.error) : "Failed to load usage");
          setData(out.body as UsageReport);
        })
        .catch(function (e) {
          if (cancelled) return;
          setData(null);
          setError(e && e.message ? String(e.message) : "Failed to load usage");
        })
        .finally(function () {
          if (!cancelled) setLoading(false);
        });
      return function () {
        cancelled = true;
      };
    },
    [product, days]
  );

  const columns = USAGE_METRIC_COLUMNS[product];
  const chartRows = useMemo(
    function () {
      const rows = data && data.tenants ? data.tenants : [];
      const out: { name: string; events: number }[] = [];
      for (let i = 0; i < rows.length; i++) {
        if (rows[i].events < 1) continue;
        out.push({ name: rows[i].displayLabel, events: rows[i].events });
      }
      return out.slice(0, 12);
    },
    [data]
  );

  const missingSources = useMemo(
    function () {
      const list = data && data.sources ? data.sources : [];
      const out: string[] = [];
      for (let i = 0; i < list.length; i++) {
        if (!list[i].available) out.push(list[i].label);
      }
      return out;
    },
    [data]
  );

  return (
    <div className="max-w-6xl">
      <h1 className="text-2xl font-bold text-white mb-1">Usage by tenant</h1>
      <p className="text-sm text-m-text-muted mb-5">
        Master-only. Totals are <span className="text-white">since reset</span>
        {" (" + ((data && data.resetDisplay) || RESET_LABEL) + ")"}.
        Auth.js master-user activity (users.is_master / login master) is excluded so it does not inflate
        BI, CRM, or Collections counts. Counts come from existing audit and activity tables — not invented
        telemetry. Ask Mike chat turns are not logged; BI Ask numbers are saved prompts and schedules.
      </p>

      <div className="flex flex-wrap gap-2 mb-3">
        {USAGE_PRODUCT_IDS.map(function (id) {
          const on = id === product;
          return (
            <button
              key={id}
              type="button"
              onClick={function () {
                setQuery({ product: id });
              }}
              className={`px-3 py-1.5 rounded text-sm border ${
                on ? "border-m-accent bg-m-dark text-white" : "border-m-border text-m-text-muted"
              }`}
            >
              {USAGE_PRODUCT_LABELS[id]}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2 mb-6">
        {USAGE_DAYS_OPTIONS.map(function (opt) {
          const on = opt === days;
          return (
            <button
              key={opt}
              type="button"
              onClick={function () {
                setQuery({ days: opt });
              }}
              className={`px-2.5 py-1 rounded text-xs border ${
                on ? "border-m-accent text-white" : "border-m-border text-m-text-muted"
              }`}
            >
              Last {opt} days
            </button>
          );
        })}
      </div>

      {error ? <UiError title="Usage by tenant" error={error} /> : null}
      {loading && !data ? <UiLoading label="Loading usage by tenant" /> : null}

      {data && !error ? (
        <div>
          {data.insufficient ? (
            <div className="ui-error mb-4" role="status">
              <p className="font-medium text-alert-critical">Insufficient usage data</p>
              <p className="mt-1 text-sm text-commentary">
                {missingSources.length
                  ? "Could not read: " + missingSources.join(", ") + ". Showing whatever landed."
                  : "One or more usage sources are unavailable."}
              </p>
            </div>
          ) : null}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
            <Kpi
              label="Events since reset"
              value={String(data.summary.totalEvents)}
              hint={data.from + " → " + data.to}
            />
            <Kpi label="Tenants with usage" value={String(data.summary.tenantsWithUsage)} hint={data.productLabel} />
            <Kpi label="Unique actors" value={String(data.summary.uniqueActors)} hint="Non-master users only" />
            <Kpi label="Last activity" value={data.summary.lastActivityAt ? fmtWhen(data.summary.lastActivityAt) : "—"} hint="Newest event in range" />
          </div>

          {data.empty ? (
            <UiEmpty>
              <p className="font-medium text-white mb-1">
                No usage since reset in the last {data.days} days
              </p>
              <p>
                {data.productLabel} has no non-master audit or activity rows for this window
                {data.resetDisplay ? " (since " + data.resetDisplay + ")" : ""}.
                Tenants with the product enabled are listed below with zeros.
              </p>
            </UiEmpty>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-6">
              <div className="xl:col-span-7">
                <ChartContainer title="Events by tenant">
                  {chartRows.length ? (
                    <div className="h-72">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={chartRows} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 4 }}>
                          <CartesianGrid stroke={GRID} strokeDasharray="3 3" />
                          <XAxis type="number" tick={TICK} allowDecimals={false} />
                          <YAxis type="category" dataKey="name" width={88} tick={TICK} />
                          <Tooltip />
                          <Bar dataKey="events" name="Events" fill={ACCENT} radius={[0, 4, 4, 0]}>
                            {chartRows.map(function (row, i) {
                              return <Cell key={row.name} fill={i === 0 ? ACCENT : ACCENT_2} />;
                            })}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <p className="text-sm text-m-text-muted">Not enough tenant activity to chart.</p>
                  )}
                </ChartContainer>
              </div>
              <div className="xl:col-span-5">
                <ChartContainer title="Daily events">
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={data.series} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                        <CartesianGrid stroke={GRID} strokeDasharray="3 3" />
                        <XAxis dataKey="date" tick={TICK} tickFormatter={fmtDay} />
                        <YAxis tick={TICK} allowDecimals={false} />
                        <Tooltip />
                        <Line type="monotone" dataKey="events" name="Events" stroke={ACCENT} dot={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </ChartContainer>
              </div>
            </div>
          )}

          {!data.empty && data.breakdown.length ? (
            <ChartContainer title="What happened">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-m-text-muted">
                      <th className="py-2 pr-4">Category</th>
                      <th className="py-2">Events</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.breakdown.map(function (row) {
                      return (
                        <tr key={row.key} className="border-t border-m-border">
                          <td className="py-2 pr-4 text-white">{row.label}</td>
                          <td className="py-2 text-m-text-muted">{row.count}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </ChartContainer>
          ) : null}

          <div className="mt-6 bg-m-card border border-m-border rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-m-text-muted">
                  <th className="px-4 py-3">Tenant</th>
                  <th className="px-3 py-3">Events</th>
                  <th className="px-3 py-3">Actors</th>
                  {columns.map(function (col) {
                    return (
                      <th key={col.key} className="px-3 py-3">
                        {col.label}
                      </th>
                    );
                  })}
                  <th className="px-3 py-3">Last activity</th>
                  <th className="px-4 py-3">Access</th>
                </tr>
              </thead>
              <tbody>
                {data.tenants.length ? (
                  data.tenants.map(function (row) {
                    return (
                      <tr key={row.tenantId} className="border-t border-m-border">
                        <td className="px-4 py-2.5 text-white">
                          <div>{row.displayLabel}</div>
                          {row.companyTag ? (
                            <div className="text-xs text-m-text-muted">{row.companyTag.toUpperCase()}</div>
                          ) : null}
                        </td>
                        <td className="px-3 py-2.5 text-white">{row.events}</td>
                        <td className="px-3 py-2.5 text-m-text-muted">{row.uniqueActors}</td>
                        {columns.map(function (col) {
                          return (
                            <td key={col.key} className="px-3 py-2.5 text-m-text-muted">
                              {row.metrics[col.key] || 0}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2.5 text-m-text-muted whitespace-nowrap">{fmtWhen(row.lastActivityAt)}</td>
                        <td className="px-4 py-2.5 text-xs text-m-text-muted">
                          {row.productEnabled ? "Enabled" : "No entitlement"}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td className="px-4 py-8 text-m-text-muted" colSpan={6 + columns.length}>
                      No tenants to list.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <p className="mt-4 text-xs text-m-text-muted">
            Since reset {data.resetDisplay || data.resetAt}. Master users (Auth.js isMaster / users.is_master)
            are excluded. Sources:{" "}
            {(data.sources || [])
              .map(function (s) {
                return s.label + (s.available ? "" : " (unavailable)");
              })
              .join(" · ") || "none"}
          </p>
        </div>
      ) : null}
    </div>
  );
}

function Kpi(props: { label: string; value: string; hint: string }) {
  return (
    <div className="bg-m-card border border-m-border rounded-xl p-4 min-w-0">
      <p className="text-xs uppercase tracking-wide text-m-text-muted mb-1">{props.label}</p>
      <p className="text-lg font-semibold text-white break-words">{props.value}</p>
      <p className="text-xs text-m-text-muted mt-1">{props.hint}</p>
    </div>
  );
}
