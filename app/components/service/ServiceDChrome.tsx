"use client";

import type { ReactNode } from "react";
import { SERVICE_NAV } from "../../lib/service/_d_contract_shims";

export default function ServiceDChrome({
  active,
  title,
  children,
  hideNav,
  print,
  overlay,
}: {
  active?: string;
  title?: string;
  children: ReactNode;
  hideNav?: boolean;
  print?: boolean;
  /** Cover BI AppShell for fixture screenshots until stream A registers ServiceShell. */
  overlay?: boolean;
}) {
  const wrap = overlay ? "fixed inset-0 z-50 overflow-auto " : "";
  if (print || hideNav) {
    return <div className={wrap + "min-h-dvh bg-m-dark text-m-text"}>{children}</div>;
  }
  return (
    <div className={wrap + "flex min-h-dvh bg-m-dark text-m-text"}>
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-m-border bg-m-sidebar">
        <div className="border-b border-m-border px-4 py-4">
          <p className="text-sm font-semibold tracking-wide">AskMike Service</p>
          <p className="text-xs text-m-text-muted">Field service</p>
        </div>
        <nav className="flex-1 py-2" aria-label="AskMike Service">
          {SERVICE_NAV.map(function (item) {
            const on = item.id === active;
            return (
              <a
                key={item.id}
                href={item.path}
                className={`flex min-h-11 items-center gap-3 px-4 py-2 text-sm ${
                  on ? "bg-m-card font-medium" : "text-m-text-muted hover:bg-m-card/60 hover:text-m-text"
                }`}
              >
                {item.name}
              </a>
            );
          })}
        </nav>
        <div className="border-t border-m-border px-4 py-3 text-xs text-m-text-muted">Maple Grove Comfort</div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-m-border bg-m-sidebar px-4 py-3">
          <p className="text-sm font-medium lg:hidden">AskMike Service</p>
          {title ? <h1 className="text-lg font-semibold">{title}</h1> : null}
        </header>
        <main className="min-w-0 flex-1 overflow-x-hidden px-4 py-5 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
