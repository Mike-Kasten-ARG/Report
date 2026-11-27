"use client";

import type { ReactNode } from "react";

/**
 * Content wrapper only. A's layout owns ServiceTopBar / ServiceSetupNeeded /
 * Pick one company. Keep `overlay` for fixture screenshots over BI AppShell.
 */
export default function ServiceDChrome({
  children,
  overlay,
  print,
}: {
  children: ReactNode;
  overlay?: boolean;
  print?: boolean;
  active?: string;
  title?: string;
  hideNav?: boolean;
}) {
  if (print) {
    return <div className="min-h-dvh bg-white text-black">{children}</div>;
  }
  const wrap = overlay ? "fixed inset-0 z-50 overflow-auto min-h-dvh bg-m-dark text-m-text " : "min-w-0 ";
  return <div className={wrap}>{children}</div>;
}
