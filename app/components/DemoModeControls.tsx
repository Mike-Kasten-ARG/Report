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
  const { allowed, enabled, setEnabled } = useDemoMode();
  if (!allowed) return null;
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

/** Master-only cluster: toggle always, badge + company wordmark when on. */
export function DemoChromeCluster({ compact = false }: { compact?: boolean }) {
  const { allowed, enabled } = useDemoMode();
  if (!allowed) return null;
  return (
    <div className="relative z-20 flex min-w-0 shrink-0 items-center gap-1.5" data-testid="demo-mode-chrome">
      <DemoToggle compact={compact} />
      {enabled ? <DemoBadge /> : null}
      {enabled && !compact ? <DemoCompanyMark className="hidden max-w-[9rem] sm:inline" /> : null}
    </div>
  );
}
