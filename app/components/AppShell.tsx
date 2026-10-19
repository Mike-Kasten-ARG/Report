"use client";

import { SessionProvider } from "next-auth/react";
import React, { Suspense } from "react";
import { usePathname } from "next/navigation";
import CollectionsShell from "./CollectionsShell";
import GroupDefaultReportControl from "./GroupDefaultReportControl";
import Sidebar from "./Sidebar";
import { ThemeProvider } from "./ThemeProvider";
import { DemoModeHintProvider } from "../lib/demo/DemoModeHint";
import { isPublicLegalPath } from "../lib/legal/publicPaths";
import { isBareProductPath, isCollectionsPath } from "../lib/products";
import TenantUnavailableWatch from "./TenantUnavailableWatch";

/**
 * next-auth 5.0.0-beta.25: `hasInitialSession = props.session !== undefined`.
 * `session={null}` sets `__NEXTAUTH._session = null`, so the mount `_getSession()`
 * does not call GET /api/auth/session (that fetch only runs when `_session === undefined`
 * or a BroadcastChannel storage event). refetchOnWindowFocus / refetchInterval stay off
 * so /login cannot re-issue a leftover Demo JWT. /login/select-tenant still fetches.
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
  const isBareChrome =
    pathname.startsWith("/login") || isPublicLegalPath(pathname) || isBareProductPath(pathname);
  const isCollections = isCollectionsPath(pathname);
  const onLoginForm = pathname === "/login";

  return (
    <SessionProvider {...(onLoginForm ? LOGIN_FORM_SESSION_PROVIDER_PROPS : {})}>
      <DemoModeHintProvider value={initialDemoMode}>
      <ThemeProvider>
        {onLoginForm ? null : <TenantUnavailableWatch />}
        {isBareChrome ? (
          <div className="min-h-dvh bg-m-dark text-m-text">{children}</div>
        ) : (
          <div className="flex min-h-dvh">
            <Suspense fallback={null}>{isCollections ? <CollectionsShell /> : <Sidebar />}</Suspense>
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
