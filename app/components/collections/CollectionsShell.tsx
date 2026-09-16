"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import ProductSwitcher from "../ProductSwitcher";

const NAV = [
  { href: "/collections", label: "Aging", match: ["/", "/homepage"] },
  { href: "/collections/letters", label: "Letters", match: ["/letters"] },
  { href: "/collections/task-list", label: "Task list", match: ["/task-list"] },
];

function collectionsNavActive(href: string, match: string[], pathname: string): boolean {
  const path = pathname || "/";
  if (href === "/collections") {
    return path === "/collections" || path === "/collections/" || path === "/collections/homepage";
  }
  for (let i = 0; i < match.length; i++) {
    const suffix = "/collections" + match[i];
    if (path === suffix || path.startsWith(suffix + "/")) return true;
  }
  return path === href || path.startsWith(href + "/");
}

export default function CollectionsShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const pathname = usePathname() || "/";

  return (
    <div
      className="relative flex min-h-dvh flex-col bg-m-dark text-m-text"
      style={{
        paddingTop: "env(safe-area-inset-top, 0px)",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
        paddingLeft: "env(safe-area-inset-left, 0px)",
        paddingRight: "env(safe-area-inset-right, 0px)",
      }}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute left-[-6rem] top-[-4rem] h-80 w-80 rounded-full bg-m-accent-2/20 blur-3xl" />
        <div className="absolute bottom-[-5rem] right-[-3rem] h-72 w-72 rounded-full bg-m-accent/15 blur-3xl" />
      </div>

      <header className="relative z-20 shrink-0 border-b border-m-border/70 bg-m-dark/80 px-4 py-4 backdrop-blur-sm sm:px-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <ProductSwitcher variant="stacked" />
          <nav aria-label="Collections" className="flex flex-wrap gap-2">
            {NAV.map(function (item) {
              const active = collectionsNavActive(item.href, item.match, pathname);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={
                    active
                      ? "inline-flex min-h-11 items-center rounded-lg bg-m-accent px-3 py-2 text-sm font-semibold text-m-on-accent"
                      : "inline-flex min-h-11 items-center rounded-lg border border-m-border px-3 py-2 text-sm font-medium text-white hover:border-m-accent/70"
                  }
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
        <div className="mt-5">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">MCubed Collections</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white sm:text-3xl">{title}</h1>
          {subtitle ? <p className="mt-2 max-w-2xl text-sm text-m-text-muted">{subtitle}</p> : null}
        </div>
      </header>

      <main className="relative z-0 flex-1 px-4 py-5 sm:px-6 sm:py-6">{children}</main>
    </div>
  );
}
