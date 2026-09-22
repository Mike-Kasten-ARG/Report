import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { LegalDocument } from "../../components/LegalDocument";
import { LEGAL_DOCS, legalDocBySlug } from "../../lib/legal/docs";
import { legalMarkdownForSlug } from "../../lib/legal/markdownSources";
import { LEGAL_BRAND_NAME } from "../../lib/legal/publicPaths";
import { renderLegalMarkdown } from "../../lib/legal/renderMarkdown";
import { LOGIN_GATE_TOKENS } from "../../lib/theme/schemes";

export const viewport: Viewport = {
  themeColor: LOGIN_GATE_TOKENS.dark,
};

type PageProps = {
  params: { slug: string };
};

export function generateStaticParams() {
  return LEGAL_DOCS.map(function (doc) {
    return { slug: doc.slug };
  });
}

export function generateMetadata({ params }: PageProps): Metadata {
  const doc = legalDocBySlug(params.slug);
  if (!doc) return { title: "Legal · " + LEGAL_BRAND_NAME };
  return {
    title: doc.title + " · " + LEGAL_BRAND_NAME,
    description: doc.summary,
  };
}

export default function LegalDocPage({ params }: PageProps) {
  const doc = legalDocBySlug(params.slug);
  const source = doc ? legalMarkdownForSlug(doc.slug) : null;
  if (!doc || !source) notFound();

  return (
    <LegalDocument title={doc.title}>
      <div dangerouslySetInnerHTML={{ __html: renderLegalMarkdown(source) }} />
    </LegalDocument>
  );
}
