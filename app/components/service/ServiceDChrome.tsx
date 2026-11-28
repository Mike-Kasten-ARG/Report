"use client";

import type { ReactNode } from "react";

/**
 * Content wrapper only. A's layout owns ServiceTopBar / ServiceSetupNeeded /
 * Pick one company.
 */
export default function ServiceDChrome({
  children,
  print,
}: {
  children: ReactNode;
  print?: boolean;
  active?: string;
  title?: string;
  hideNav?: boolean;
}) {
  if (print) {
    return <div className="min-h-dvh bg-white text-black">{children}</div>;
  }
  return <div className="min-w-0">{children}</div>;
}
