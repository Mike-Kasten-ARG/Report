"use client";

import Link from "next/link";
import { useDrillMenu } from "./ContextMenu";
import { KpiSkelBar } from "./DashLoadStates";
import type { DrilldownQuery } from "../lib/drilldown";
import { COPY } from "../lib/copy/format";
import { DASH_SLICES_ERROR } from "../lib/dashSliceLoad";
import type { IconName } from "../lib/icons";
import Icon from "./icons/Icon";

interface KPICardProps {
  title: string;
  value: string;
  /** Exact amount for hover / SR when the card shows an abbreviated value. */
  exactValue?: string;
  trend?: string;
  trendUp?: boolean;
  /** Hover text for the trend line (compared dates). */
  trendTitle?: string;
  subtitle?: string;
  subtitlePending?: boolean;
  /** Skeleton the value slot only; title, subtitle, and card size stay put. */
  valuePending?: boolean;
  /** Quiet slice-failure copy in the value slot; Retry stays in-card. */
  valueError?: boolean;
  onRetry?: () => void;
  drilldown?: DrilldownQuery;
  valueClassName?: string;
  /** Strongest ink for the 2-second exec number. */
  tone?: "primary" | "secondary";
  icon?: IconName;
  /** Short empty-state copy that must wrap inside a narrow card. */
  status?: boolean;
  /** Both-theme size clamp for a value that already clipped in dark on main. */
  fitValue?: boolean;
}

export default function KPICard({
  title,
  value,
  exactValue,
  trend,
  trendUp,
  trendTitle,
  subtitle,
  subtitlePending,
  valuePending = false,
  valueError = false,
  onRetry,
  drilldown,
  valueClassName,
  tone = "secondary",
  icon,
  status = false,
  fitValue = false,
}: KPICardProps) {
  const { bind } = useDrillMenu();
  const handlers = drilldown ? bind(drilldown) : null;
  const valueTone = tone === "primary" ? "text-kpi-primary text-2xl sm:text-3xl" : "text-kpi-secondary text-xl sm:text-2xl";
  const hoverExact = exactValue && exactValue !== value ? exactValue : undefined;

  const card = (
    <>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="min-w-0 text-[11px] font-medium uppercase tracking-wider text-commentary whitespace-normal">{title}</p>
        {icon ? (
          <span className="icon-well icon-well-nav shrink-0">
            <Icon name={icon} size={16} />
          </span>
        ) : null}
      </div>
      {valueError ? (
        <div>
          <p className="text-sm font-medium leading-snug text-alert-critical" role="alert">
            {DASH_SLICES_ERROR}
          </p>
          {onRetry ? (
            <button
              type="button"
              className="ui-btn mt-2 text-xs"
              onClick={function (e) {
                e.preventDefault();
                e.stopPropagation();
                onRetry();
              }}
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : (
        <p
          className={
            status
              ? "max-w-full text-[13px] font-semibold leading-snug text-white"
              : `kpi-card-value${fitValue ? " kpi-card-value-fit" : ""} font-semibold tracking-tight whitespace-nowrap tabular-nums overflow-hidden ${valueClassName || valueTone}`
          }
          style={status ? { whiteSpace: "normal", overflowWrap: "anywhere" } : undefined}
          title={valuePending ? undefined : hoverExact || value}
          role={valuePending ? "status" : undefined}
          aria-label={valuePending ? "Loading " + title : undefined}
        >
          {valuePending ? (
            <KpiSkelBar strong className="inline-block h-[0.72em] w-[3.75ch] align-middle" />
          ) : (
            <>
              {value}
              {hoverExact ? <span className="sr-only"> Exact {hoverExact}</span> : null}
            </>
          )}
        </p>
      )}
      {trend && (
        <p
          className={`text-sm mt-1.5 ${
            trendUp === true ? "text-green-400" : trendUp === false ? "text-alert-critical" : "text-commentary"
          }`}
          title={trendTitle || undefined}
        >
          {trend}
        </p>
      )}
      {subtitlePending ? (
        <p className="ui-skel ui-skel-line w-3/4 mt-1.5" role="status" aria-label="Loading overdue" />
      ) : subtitle ? (
        <p className="text-xs text-commentary mt-1.5 leading-relaxed">{subtitle}</p>
      ) : null}
      {drilldown && !valueError && (
        <p className="mt-2 inline-flex items-center gap-0.5 text-[11px] text-drill">
          {COPY.viewRawData}
          <Icon name="chevron-right" size={16} />
        </p>
      )}
    </>
  );

  const className =
    "group block min-w-0 h-full bg-m-card rounded-xl p-4 sm:p-5 border border-m-border hover:border-m-accent/50 transition-colors";

  if (handlers && !valueError) {
    return (
      <Link
        href={handlers.href}
        className={`${className} cursor-pointer`}
        title={hoverExact ? hoverExact + " — " + handlers.title : handlers.title}
        onContextMenu={handlers.onContextMenu}
      >
        {card}
      </Link>
    );
  }

  return <div className={className}>{card}</div>;
}
