import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { LegalDocument } from "../components/LegalDocument";
import { legalMarkdownForCanonical } from "../lib/legal/markdownSources";
import {
  LEGAL_BRAND_NAME,
  LEGAL_COMPANY_FULL,
} from "../lib/legal/publicPaths";
import { renderLegalMarkdown, stripCounselDraftHeading } from "../lib/legal/renderMarkdown";
import { LOGIN_GATE_TOKENS } from "../lib/theme/schemes";

export const viewport: Viewport = {
  themeColor: LOGIN_GATE_TOKENS.dark,
};

export const metadata: Metadata = {
  title: "Privacy Policy · " + LEGAL_BRAND_NAME,
  description:
    "Draft privacy policy for " + LEGAL_COMPANY_FULL + ". For counsel review.",
};

export default function PrivacyPage() {
  const source = legalMarkdownForCanonical("privacy");
  if (!source) notFound();

  return (
    <LegalDocument title="Privacy Policy">
      <div
        dangerouslySetInnerHTML={{
          __html: renderLegalMarkdown(stripCounselDraftHeading(source)),
        }}
      />
    </LegalDocument>
  );
}
