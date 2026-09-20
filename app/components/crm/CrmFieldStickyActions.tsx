import type { ReactNode } from "react";
import { CRM_FIELD_STICKY_SLOT } from "../../lib/crm/fieldSales";

/**
 * Primary field actions stay on-screen on a phone / tablet.
 * Desktop keeps the same row in document flow so the desk layout does not jump.
 */
export default function CrmFieldStickyActions({ children }: { children: ReactNode }) {
  return (
    <div
      data-crm-slot={CRM_FIELD_STICKY_SLOT}
      className="fixed inset-x-0 bottom-0 z-20 border-t border-m-border bg-m-sidebar/95 px-3 pt-2 backdrop-blur-md md:static md:z-0 md:mt-6 md:border-0 md:bg-transparent md:px-0 md:pt-0 md:backdrop-blur-none"
      style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom, 0px))" }}
    >
      {children}
    </div>
  );
}
