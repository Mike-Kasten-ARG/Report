export type LegalDoc = {
  slug: string;
  title: string;
  href: string;
  file: string;
  summary: string;
  internal?: boolean;
};

/** Counsel pack pages under /legal. Privacy and Terms stay on their canonical routes. */
export const LEGAL_DOCS: LegalDoc[] = [
  {
    slug: "msa",
    title: "Master Service Agreement",
    href: "/legal/msa",
    file: "msa.md",
    summary: "Draft B2B SaaS MSA for AskMike.AI. Not executed.",
  },
  {
    slug: "dpa",
    title: "Data Processing Addendum",
    href: "/legal/dpa",
    file: "dpa.md",
    summary: "Draft DPA for Customer Data processed in the Services.",
  },
  {
    slug: "subprocessors",
    title: "Subprocessors",
    href: "/legal/subprocessors",
    file: "subprocessors.md",
    summary: "Working list of infrastructure and AI subprocessors.",
  },
  {
    slug: "ai-data",
    title: "AI data processing",
    href: "/legal/ai-data",
    file: "ai-data-processing-one-pager.md",
    summary: "Plain-language explainer of AI feature data flows. Not a warranty.",
  },
  {
    slug: "security",
    title: "Security questionnaire pack",
    href: "/legal/security",
    file: "security-questionnaire-pack.md",
    summary: "Draft vendor security Q&A. No fake certifications.",
  },
  {
    slug: "certifications",
    title: "Security certifications",
    href: "/legal/certifications",
    file: "certifications-roadmap.md",
    summary:
      "SOC 2 and ISO are not obtained and not being pursued. Links to DPA, security pack, and subprocessors.",
  },
  {
    slug: "openai-mam-checklist",
    title: "OpenAI MAM / ZDR checklist",
    href: "/legal/openai-mam-checklist",
    file: "openai-mam-checklist.md",
    summary:
      "Internal stub for Mike. Do not claim MAM or ZDR is enabled until this checklist is confirmed.",
    internal: true,
  },
];

export function legalDocBySlug(slug: string | undefined): LegalDoc | null {
  const id = String(slug || "").trim();
  if (!id) return null;
  for (let i = 0; i < LEGAL_DOCS.length; i++) {
    if (LEGAL_DOCS[i].slug === id) return LEGAL_DOCS[i];
  }
  return null;
}
