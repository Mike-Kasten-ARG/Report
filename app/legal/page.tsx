import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { LegalDocument } from "../components/LegalDocument";
import { LEGAL_DOCS } from "../lib/legal/docs";
import {
  LEGAL_BRAND_NAME,
  LEGAL_COMPANY_LINE,
  LEGAL_PRODUCT_NAME,
} from "../lib/legal/publicPaths";
import { LOGIN_GATE_TOKENS } from "../lib/theme/schemes";

export const viewport: Viewport = {
  themeColor: LOGIN_GATE_TOKENS.dark,
};

export const metadata: Metadata = {
  title: "Legal · " + LEGAL_BRAND_NAME,
  description:
    "Draft counsel pack for " +
    LEGAL_BRAND_NAME +
    " / " +
    LEGAL_PRODUCT_NAME +
    ", " +
    LEGAL_COMPANY_LINE +
    ".",
};

export default function LegalIndexPage() {
  return (
    <LegalDocument title="Legal">
      <p>
        Public drafts for counsel. None of these documents is executed, and none is legal
        advice. Privacy and Terms stay on their own routes; the rest of the pack lives here.
      </p>
      <h2>Site policies</h2>
      <ul>
        <li>
          <Link href="/privacy">Privacy Policy</Link> — <code>/privacy</code>
        </li>
        <li>
          <Link href="/terms">Terms of Service</Link> — <code>/terms</code>
        </li>
      </ul>
      <h2>Counsel pack</h2>
      <ul>
        {LEGAL_DOCS.map(function (doc) {
          return (
            <li key={doc.slug}>
              <Link href={doc.href}>{doc.title}</Link>
              {doc.internal ? " (internal checklist, still public as draft)" : ""}
              {" — "}
              {doc.summary} <code>{doc.href}</code>
            </li>
          );
        })}
      </ul>
    </LegalDocument>
  );
}
