"use client";

import { SessionProvider } from "next-auth/react";
import React, { Suspense } from "react";
import { usePathname } from "next/navigation";
import CollectionsShell from "./CollectionsShell";
import ServiceShell from "./service/ServiceShell";
import GroupDefaultReportControl from "./GroupDefaultReportControl";
import Sidebar from "./Sidebar";
import { ThemeProvider } from "./ThemeProvider";
import { DemoModeHintProvider } from "../lib/demo/DemoModeHint";
import { isPublicLegalPath } from "../lib/legal/publicPaths";
import { isBareProductPath, isCollectionsPath, isServicePath } from "../lib/products";
import { sessionProviderMountKey } from "../lib/auth/selectTenantClientSession";

/** Which AppShell chrome a route gets. Coming Soon products must be "sidebar". */
export function appShellChrome(pathname: string): "bare" | "collections" | "service" | "sidebar" {
  const path = pathname || "";
  if (path.startsWith("/login") || isPublicLegalPath(path) || isBareProductPath(path)) {
    return "bare";
  }
  if (isCollectionsPath(path)) return "collections";
  if (isServicePath(path)) return "service";
  return "sidebar";
}

/**
 * next-auth 5.0.0-beta.25: `hasInitialSession = props.session !== undefined`.
 * `session={null}` sets `__NEXTAUTH._session = null`, so the mount `_getSession()`
 * does not call GET /api/auth/session (that fetch only runs when `_session === undefined`
 * or a BroadcastChannel storage event). refetchOnWindowFocus / refetchInterval stay off
 * so /login cannot re-issue a leftover Demo JWT.
 *
 * Key the provider `login-form` vs `app`. Leaving `/login` remounts it so
 * `_session` becomes undefined again and `/login/select-tenant` can fetch.
 * Changing `session={null}` off without a remount left that page stuck on
 * "Loading tenants…".
 */
export const LOGIN_FORM_SESSION_PROVIDER_PROPS = {
  session: null,
  refetchOnWindowFocus: false,
  refetchInterval: 0,
} as const;

export default function AppShell({
  children,
  initialDemoMode = false,
}: {
  children: React.ReactNode;
  initialDemoMode?: boolean;
}) {
  const pathname = usePathname() || "";
  const chrome = appShellChrome(pathname);
  const isBareChrome = chrome === "bare";
  const isCollections = chrome === "collections";
  const isService = chrome === "service";
  const onLoginForm = pathname === "/login";
  const mountKey = sessionProviderMountKey(pathname);

  return (
    <SessionProvider key={mountKey} {...(onLoginForm ? LOGIN_FORM_SESSION_PROVIDER_PROPS : {})}>
      <DemoModeHintProvider value={initialDemoMode}>
      <ThemeProvider>
        {isBareChrome ? (
          <div className="min-h-dvh bg-m-dark text-m-text">{children}</div>
        ) : (
          <div className="flex min-h-dvh">
            <Suspense fallback={null}>
              {isCollections ? <CollectionsShell /> : isService ? <ServiceShell /> : <Sidebar />}
            </Suspense>
            <main className="app-main flex-1 min-w-0 w-full lg:ml-64 px-3 py-4 sm:px-6 sm:py-6 lg:px-8 bg-m-dark overflow-x-hidden overflow-y-auto">
              <Suspense fallback={null}>
                <GroupDefaultReportControl />
              </Suspense>
              <Suspense fallback={null}>{children}</Suspense>
            </main>
          </div>
        )}
      </ThemeProvider>
      </DemoModeHintProvider>
    </SessionProvider>
  );
}
