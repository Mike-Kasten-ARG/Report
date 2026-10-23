"use client";

import { useTheme } from "./ThemeProvider";
import Icon from "./icons/Icon";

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
      aria-label={light ? "Use dark theme" : "Use light theme"}
      title={light ? "Switch to dark theme" : "Switch to light theme"}
      onClick={function () {
        setAppearance(light ? "dark" : "light");
      }}
      className={
        compact
          ? "inline-flex h-11 w-11 items-center justify-center rounded-lg text-m-text hover:bg-m-card " + className
          : "ui-btn w-full gap-2 " + className
      }
    >
      <Icon name={light ? "moon" : "sun"} size={20} />
      {compact ? <span className="sr-only">{light ? "Dark theme" : "Light theme"}</span> : <span>{light ? "Dark theme" : "Light theme"}</span>}
    </button>
  );
}
