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
      aria-label="Light theme"
      title="Light theme"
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
      {compact ? <span className="sr-only">Light theme</span> : <span>Light theme</span>}
    </button>
  );
}
