"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CUSTOM_BRIEF_PATH, MORNING_BRIEF_PATH } from "../lib/briefing/customBriefShared";

const TABS = [
  { name: "Morning Brief", path: MORNING_BRIEF_PATH },
  { name: "Custom Brief", path: CUSTOM_BRIEF_PATH },
];

export default function MorningBriefSubnav({ suffix }: { suffix?: string }) {
  const pathname = usePathname();
  const qs = suffix || "";

  function hrefFor(path: string) {
    return path + qs;
  }

  function active(path: string) {
    if (path === CUSTOM_BRIEF_PATH) return pathname === CUSTOM_BRIEF_PATH || pathname.indexOf(CUSTOM_BRIEF_PATH + "/") === 0;
    return pathname === MORNING_BRIEF_PATH;
  }

  return (
    <nav aria-label="Morning Brief sections" className="mb-5 flex flex-wrap gap-2">
      {TABS.map(function (tab) {
        const on = active(tab.path);
        return (
          <Link
            key={tab.path}
            href={hrefFor(tab.path)}
            aria-current={on ? "page" : undefined}
            className={
              "min-h-11 inline-flex items-center rounded-lg border px-3 py-2 text-sm transition-colors " +
              (on
                ? "border-m-accent bg-m-accent/15 text-m-accent font-medium"
                : "border-m-border bg-m-card text-m-text hover:text-white hover:border-m-accent/50")
            }
          >
            {tab.name}
          </Link>
        );
      })}
    </nav>
  );
}
