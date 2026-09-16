import type { ReactNode } from "react";
import CollectionsManagerStrip from "./CollectionsManagerStrip";

/** Shared KPI strip above Aging / Task List. Does not replace Coder 1 aging cards. */
export default function CollectionsPageFrame({ children }: { children: ReactNode }) {
  return (
    <div>
      <CollectionsManagerStrip />
      {children}
    </div>
  );
}
