"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import {
  applyLoginGateTheme,
  applyThemeToDocument,
  appearanceTokens,
  COLOR_SCHEMES,
  DEFAULT_APPEARANCE,
  DEFAULT_THEME_ID,
  getColorScheme,
  isLoginGatePath,
  isThemeId,
  normalizeAppearance,
  normalizeThemeId,
  persistAppearance,
  persistThemeLocally,
  readStoredAppearance,
  readStoredThemeId,
  type Appearance,
  type ColorScheme,
  type ThemeId,
  type ThemeTokens,
} from "../lib/theme";

type ThemeContextValue = {
  themeId: ThemeId;
  scheme: ColorScheme;
  schemes: ColorScheme[];
  appearance: Appearance;
  tokens: ThemeTokens;
  setTheme: (themeId: string) => void;
  setAppearance: (appearance: string) => void;
  saving: boolean;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** next-auth 5 production: useSession() is undefined with no SessionProvider. */
export function sessionFromUseSession(sess: { data?: unknown; status?: string } | null | undefined) {
  return {
    session: (sess?.data ?? null) as { user?: { tenantId?: string | null } } | null,
    status: sess?.status ?? "unauthenticated",
  };
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const sess = useSession();
  const session = sess?.data ?? null;
  const status = sess?.status ?? "unauthenticated";
  const pathname = usePathname() || "";
  const onLoginGate = isLoginGatePath(pathname);
  const tenantId = session && session.user ? session.user.tenantId : null;
  const [themeId, setThemeId] = useState<ThemeId>(DEFAULT_THEME_ID);
  const [appearance, setAppearanceState] = useState<Appearance>(DEFAULT_APPEARANCE);
  const [saving, setSaving] = useState(false);

  useEffect(function () {
    const stored = readStoredThemeId();
    const storedAppearance = readStoredAppearance();
    setThemeId(stored);
    setAppearanceState(storedAppearance);
    if (isLoginGatePath(typeof location !== "undefined" ? location.pathname : "")) {
      applyLoginGateTheme();
      return;
    }
    applyThemeToDocument(stored, storedAppearance);
  }, []);

  useEffect(
    function () {
      if (onLoginGate) {
        applyLoginGateTheme();
        return;
      }
      applyThemeToDocument(themeId, appearance);
    },
    [onLoginGate, themeId, appearance]
  );

  useEffect(
    function () {
      if (onLoginGate) return;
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
          applyThemeToDocument(next, appearance);
          persistThemeLocally(next);
        })
        .catch(function () {
          /* keep local */
        });
      return function () {
        cancelled = true;
      };
    },
    [status, tenantId, onLoginGate]
  );

  const setTheme = useCallback(
    function (nextId: string) {
      const next = normalizeThemeId(nextId);
      setThemeId(next);
      applyThemeToDocument(next, appearance);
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
    },
    [appearance]
  );

  const setAppearance = useCallback(
    function (nextAppearance: string) {
      const next = normalizeAppearance(nextAppearance);
      setAppearanceState(next);
      persistAppearance(next);
      if (isLoginGatePath(typeof location !== "undefined" ? location.pathname : "")) {
        applyLoginGateTheme();
        return;
      }
      applyThemeToDocument(themeId, next);
    },
    [themeId]
  );

  const value = useMemo<ThemeContextValue>(
    function () {
      return {
        themeId: themeId,
        scheme: getColorScheme(themeId),
        schemes: COLOR_SCHEMES,
        appearance: appearance,
        tokens: appearanceTokens(appearance, getColorScheme(themeId).tokens),
        setTheme: setTheme,
        setAppearance: setAppearance,
        saving: saving,
      };
    },
    [themeId, appearance, setTheme, setAppearance, saving]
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
