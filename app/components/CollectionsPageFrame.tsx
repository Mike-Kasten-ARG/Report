import type { ReactNode } from "react";
import CollectionsAccessGate from "./collections/CollectionsAccessGate";
import CollectionsAskMikePanel from "./CollectionsAskMikePanel";
import CollectionsManagerStrip from "./CollectionsManagerStrip";

/** Shared KPI strip + Ask Mike above Aging / Task List. Does not replace Coder 1 aging cards. */
export default function CollectionsPageFrame({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <CollectionsAccessGate title={title}>
      <div>
        <CollectionsManagerStrip />
        <CollectionsAskMikePanel />
        {children}
      </div>
    </CollectionsAccessGate>
  );
}
