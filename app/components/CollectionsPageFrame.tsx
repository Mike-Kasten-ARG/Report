import type { ReactNode } from "react";
import CollectionsAskMikePanel from "./CollectionsAskMikePanel";
import CollectionsManagerStrip from "./CollectionsManagerStrip";

/** Shared KPI strip + Ask Mike above Aging / Task List. Does not replace Coder 1 aging cards. */
export default function CollectionsPageFrame({ children }: { children: ReactNode }) {
  return (
    <div>
      <CollectionsManagerStrip />
      <CollectionsAskMikePanel />
      {children}
    </div>
  );
}
