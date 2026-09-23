"use client";

import { DEMO_COMPANY_NAME } from "../lib/demo/overlay";
import { useDemoMode } from "../lib/demo/useDemoMode";

export function DemoBadge({ className = "" }: { className?: string }) {
  const { enabled } = useDemoMode();
  if (!enabled) return null;
  return (
    <span
      data-testid="demo-mode-badge"
      role="status"
      title="Demo Mode is on — real dollars, fictional names"
      className={
        "inline-flex min-h-7 shrink-0 items-center rounded-md border border-amber-400/70 bg-amber-400/15 px-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-amber-200 " +
        className
      }
    >
      Demo
    </span>
  );
}

export function DemoCompanyMark({ className = "" }: { className?: string }) {
  const { enabled } = useDemoMode();
  if (!enabled) return null;
  return (
    <span
      data-testid="demo-company-mark"
      title={DEMO_COMPANY_NAME}
      className={"truncate text-sm font-semibold tracking-tight text-white " + className}
    >
      Mike&apos;s Supply House
    </span>
  );
}

export function DemoToggle({ compact = false, className = "" }: { compact?: boolean; className?: string }) {
  const { allowed, enabled, locked, setEnabled } = useDemoMode();
  if (!allowed || locked) return null;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      data-testid="demo-mode-toggle"
      title={enabled ? "Turn off Demo Mode" : "Show " + DEMO_COMPANY_NAME + " overlay"}
      onClick={function () {
        setEnabled(!enabled);
      }}
      className={
        "inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2 text-xs font-semibold " +
        (enabled
          ? "border-amber-400/60 bg-amber-400/10 text-amber-100"
          : "border-m-border bg-m-card/60 text-m-text-muted hover:text-white") +
        (className ? " " + className : "")
      }
    >
      <span
        aria-hidden="true"
        className={
          "inline-flex h-3.5 w-6 items-center rounded-full p-0.5 " + (enabled ? "bg-amber-400 justify-end" : "bg-m-border justify-start")
        }
      >
        <span className="h-2.5 w-2.5 rounded-full bg-m-dark" />
      </span>
      {compact ? "Demo" : enabled ? "Demo on" : "Demo"}
    </button>
  );
}

/** Master toggle plus badge/wordmark. Forced demo users get badge/wordmark only. */
export function DemoChromeCluster({
  compact = false,
  layout = "inline",
}: {
  compact?: boolean;
  layout?: "inline" | "rail";
}) {
  const { allowed, enabled, locked } = useDemoMode();
  if (!allowed && !enabled) return null;
  const rail = layout === "rail";
  const showToggle = allowed && !locked;
  return (
    <div
      className={
        rail
          ? "relative z-30 flex w-full min-w-0 items-center gap-2"
          : "relative z-30 flex min-w-0 shrink-0 items-center gap-1.5"
      }
      data-testid="demo-mode-chrome"
      data-demo-layout={layout}
      data-demo-forced={locked || (!allowed && enabled) ? "true" : undefined}
    >
      {showToggle ? <DemoToggle compact={compact} className={rail && !compact ? "min-h-9 px-3" : ""} /> : null}
      {enabled ? <DemoBadge /> : null}
      {enabled && !compact ? <DemoCompanyMark className="hidden max-w-[9rem] sm:inline" /> : null}
    </div>
  );
}

/** Own row under the BI / Collections wordmark so the logo cannot cover the switch. */
export function DemoSidebarSlot({ collapsed = false }: { collapsed?: boolean }) {
  const { allowed, enabled } = useDemoMode();
  if (!allowed && !enabled) return null;
  return (
    <div
      className={collapsed ? "mb-2 flex justify-center" : "mb-3"}
      data-testid="demo-mode-rail"
    >
      <DemoChromeCluster compact={collapsed} layout="rail" />
    </div>
  );
}
