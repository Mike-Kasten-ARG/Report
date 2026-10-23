"use client";

import { useTheme } from "./ThemeProvider";

function SwitchTrack({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors " +
        (on ? "border-m-accent bg-m-accent" : "border-m-border bg-m-dark")
      }
    >
      <span
        className={
          "inline-block h-5 w-5 rounded-full shadow-sm transition-transform " +
          (on ? "translate-x-[1.35rem] bg-white" : "translate-x-0.5 bg-m-text")
        }
      />
    </span>
  );
}

export default function ThemeToggle({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
}) {
  const { appearance, setAppearance } = useTheme();
  const light = appearance === "light";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={light}
      aria-label="Light theme"
      title="Light theme"
      onClick={function () {
        setAppearance(light ? "dark" : "light");
      }}
      className={
        compact
          ? "inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-lg px-2 text-m-text hover:bg-m-card " +
            className
          : "ui-btn w-full min-w-0 justify-between gap-3 overflow-hidden " + className
      }
    >
      {compact ? (
        <>
          <span className="sr-only">Light theme</span>
          <SwitchTrack on={light} />
        </>
      ) : (
        <>
          <span className="min-w-0 truncate">Light theme</span>
          <span className="inline-flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-m-text-muted">
              {light ? "On" : "Off"}
            </span>
            <SwitchTrack on={light} />
          </span>
        </>
      )}
    </button>
  );
}
