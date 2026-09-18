import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { helpModuleById, resolveHelpLocation } from "../../../lib/help/catalog";
import HelpDesk from "../HelpDesk";

type HelpModuleParams = { module: string };

export function generateMetadata({ params }: { params: HelpModuleParams }): Metadata {
  const module = helpModuleById(params.module);
  if (!module) return { title: "Help · Workspace · Ask Mike BI" };
  return { title: module.name + " · Help · Ask Mike BI" };
}

export default function HelpModulePage({ params }: { params: HelpModuleParams }) {
  const location = resolveHelpLocation(params.module);
  if (!location) notFound();
  return <HelpDesk location={location} />;
}
