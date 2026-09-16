"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import {
  applyThemeToDocument,
  COLOR_SCHEMES,
  DEFAULT_THEME_ID,
  getColorScheme,
  isThemeId,
  normalizeThemeId,
  persistThemeLocally,
  readStoredThemeId,
  type ColorScheme,
  type ThemeId,
} from "../lib/theme";

type ThemeContextValue = {
  themeId: ThemeId;
  scheme: ColorScheme;
  schemes: ColorScheme[];
  setTheme: (themeId: string) => void;
  saving: boolean;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession();
  const tenantId = session && session.user ? session.user.tenantId : null;
  const [themeId, setThemeId] = useState<ThemeId>(DEFAULT_THEME_ID);
  const [saving, setSaving] = useState(false);

  useEffect(function () {
    const stored = readStoredThemeId();
    setThemeId(stored);
    applyThemeToDocument(stored);
  }, []);

  useEffect(
    function () {
      if (status !== "authenticated" || !tenantId) return;
      let cancelled = false;
      fetch("/api/settings/theme")
        .then(function (res) {
          return res.json();
        })
        .then(function (data) {
          if (cancelled) return;
          if (!isThemeId(data && data.themeId)) return;
          const next = data.themeId;
          setThemeId(next);
          applyThemeToDocument(next);
          persistThemeLocally(next);
        })
        .catch(function () {
          /* keep local */
        });
      return function () {
        cancelled = true;
      };
    },
    [status, tenantId]
  );

  const setTheme = useCallback(function (nextId: string) {
    const next = normalizeThemeId(nextId);
    setThemeId(next);
    applyThemeToDocument(next);
    persistThemeLocally(next);
    setSaving(true);
    fetch("/api/settings/theme", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ themeId: next }),
    })
      .catch(function () {
        /* local persistence still holds */
      })
      .finally(function () {
        setSaving(false);
      });
  }, []);

  const value = useMemo<ThemeContextValue>(
    function () {
      return {
        themeId: themeId,
        scheme: getColorScheme(themeId),
        schemes: COLOR_SCHEMES,
        setTheme: setTheme,
        saving: saving,
      };
    },
    [themeId, setTheme, saving]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within ThemeProvider");
  }
  return ctx;
}
