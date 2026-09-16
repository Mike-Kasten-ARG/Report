"use client";

import { SessionProvider } from "next-auth/react";
import { Suspense } from "react";
import { usePathname } from "next/navigation";
import Sidebar from "./Sidebar";
import { ThemeProvider } from "./ThemeProvider";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "";
  const isLogin = pathname.startsWith("/login");

  return (
    <SessionProvider>
      <ThemeProvider>
        {isLogin ? (
          <div className="min-h-screen bg-m-dark text-m-text">{children}</div>
        ) : (
          <div className="flex min-h-screen">
            <Suspense fallback={null}>
              <Sidebar />
            </Suspense>
            <main className="flex-1 ml-64 p-6 bg-m-dark overflow-auto">
              <Suspense fallback={null}>{children}</Suspense>
            </main>
          </div>
        )}
      </ThemeProvider>
    </SessionProvider>
  );
}
