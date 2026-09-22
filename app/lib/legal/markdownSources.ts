import aiData from "../../../content/legal/ai-data-processing-one-pager.md";
import certifications from "../../../content/legal/certifications-roadmap.md";
import dpa from "../../../content/legal/dpa.md";
import msa from "../../../content/legal/msa.md";
import openaiMam from "../../../content/legal/openai-mam-checklist.md";
import security from "../../../content/legal/security-questionnaire-pack.md";
import subprocessors from "../../../content/legal/subprocessors.md";

const BY_SLUG: Record<string, string> = {
  msa: msa,
  dpa: dpa,
  subprocessors: subprocessors,
  "ai-data": aiData,
  security: security,
  certifications: certifications,
  "openai-mam-checklist": openaiMam,
};

export function legalMarkdownForSlug(slug: string): string | null {
  const src = BY_SLUG[slug];
  return typeof src === "string" && src ? src : null;
}
