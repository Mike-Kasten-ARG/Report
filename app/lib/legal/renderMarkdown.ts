import { marked } from "marked";

const MD_HREF: Record<string, string> = {
  "privacy.md": "/privacy",
  "terms.md": "/terms",
  "MSA.md": "/legal/msa",
  "DPA.md": "/legal/dpa",
  "SUBPROCESSORS.md": "/legal/subprocessors",
  "subprocessors.md": "/legal/subprocessors",
  "AI-data-processing-one-pager.md": "/legal/ai-data",
  "ai-data-processing-one-pager.md": "/legal/ai-data",
  "security-questionnaire-pack.md": "/legal/security",
  "certifications-roadmap.md": "/legal/certifications",
  "OPENAI-MAM-CHECKLIST.md": "/legal/openai-mam-checklist",
};

/** Drop a leftover counsel-banner H1 if an older source still includes one. */
export function stripCounselDraftHeading(source: string): string {
  return String(source || "").replace(/^#\s*DRAFT FOR COUNSEL REVIEW[^\n]*\n+/, "");
}

marked.setOptions({ gfm: true, breaks: false });

export function rewriteLegalMdLinks(source: string): string {
  let next = String(source || "");
  const names = Object.keys(MD_HREF);
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    const href = MD_HREF[name];
    next = next.split("](" + name + ")").join("](" + href + ")");
    next = next.split("`" + name + "`").join("[" + name + "](" + href + ")");
  }
  return next;
}

export function renderLegalMarkdown(source: string): string {
  const rewritten = rewriteLegalMdLinks(source);
  return String(marked.parse(rewritten, { async: false }));
}
