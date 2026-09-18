import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { resolveHelpLocation } from "../../../../lib/help/catalog";
import HelpDesk from "../../HelpDesk";

type HelpArticleParams = { module: string; article: string };

export function generateMetadata({ params }: { params: HelpArticleParams }): Metadata {
  const location = resolveHelpLocation(params.module, params.article);
  if (!location) return { title: "Help · Workspace · Ask Mike BI" };
  return { title: location.article.title + " · Help · Ask Mike BI" };
}

export default function HelpArticlePage({ params }: { params: HelpArticleParams }) {
  const location = resolveHelpLocation(params.module, params.article);
  if (!location) notFound();
  return <HelpDesk location={location} />;
}
