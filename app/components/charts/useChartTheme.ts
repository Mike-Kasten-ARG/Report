"use client";

import { useMemo } from "react";
import { chartThemeFromDocument, fallbackChartTheme } from "../../lib/theme/chart";
import { useTheme } from "../ThemeProvider";

export function useChartTheme() {
  const { appearance, themeId } = useTheme();
  return useMemo(
    function () {
      if (typeof document === "undefined") return fallbackChartTheme(appearance);
      return chartThemeFromDocument(document.documentElement);
    },
    [appearance, themeId]
  );
}
