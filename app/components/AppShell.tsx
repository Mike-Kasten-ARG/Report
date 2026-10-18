"use client";

import { SessionProvider } from "next-auth/react";
import { Suspense } from "react";
import { usePathname } from "next/navigation";
import CollectionsShell from "./CollectionsShell";
import GroupDefaultReportControl from "./GroupDefaultReportControl";
import Sidebar from "./Sidebar";
import { ThemeProvider } from "./ThemeProvider";
import { DemoModeHintProvider } from "../lib/demo/DemoModeHint";
import { isPublicLegalPath } from "../lib/legal/publicPaths";
import { isBareProductPath, isCollectionsPath } from "../lib/products";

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
  // /login/select-tenant uses useSession(). The login form must not mount
  // SessionProvider: GET /api/auth/session is outside the middleware matcher
  // and would re-issue a leftover Demo JWT while the signed-out marker is on.
  const skipSessionProvider = pathname === "/login";

  const inner = (
      <DemoModeHintProvider value={initialDemoMode}>
      <ThemeProvider>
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
  );

  if (skipSessionProvider) return inner;
  return <SessionProvider>{inner}</SessionProvider>;
}
