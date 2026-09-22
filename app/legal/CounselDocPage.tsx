import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { LegalDocument } from "../components/LegalDocument";
import { legalDocBySlug } from "../lib/legal/docs";
import { legalMarkdownForSlug } from "../lib/legal/markdownSources";
import { LEGAL_BRAND_NAME } from "../lib/legal/publicPaths";
import { renderLegalMarkdown, stripCounselDraftHeading } from "../lib/legal/renderMarkdown";
import { LOGIN_GATE_TOKENS } from "../lib/theme/schemes";

export const counselViewport: Viewport = {
  themeColor: LOGIN_GATE_TOKENS.dark,
};

export function counselDocMetadata(slug: string): Metadata {
  const doc = legalDocBySlug(slug);
  if (!doc) return { title: "Legal · " + LEGAL_BRAND_NAME };
  return {
    title: doc.title + " · " + LEGAL_BRAND_NAME,
    description: doc.summary,
  };
}

export function CounselDocPage({ slug }: { slug: string }) {
  const doc = legalDocBySlug(slug);
  const source = doc ? legalMarkdownForSlug(doc.slug) : null;
  if (!doc || !source) notFound();

  return (
    <LegalDocument title={doc.title}>
      <div
        dangerouslySetInnerHTML={{
          __html: renderLegalMarkdown(stripCounselDraftHeading(source)),
        }}
      />
    </LegalDocument>
  );
}
