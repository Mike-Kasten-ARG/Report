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
      <ul>
        <li>
          <Link href="/privacy">Privacy Policy</Link>
        </li>
        <li>
          <Link href="/terms">Terms of Service</Link>
        </li>
        {LEGAL_DOCS.map(function (doc) {
          return (
            <li key={doc.slug}>
              <Link href={doc.href}>{doc.title}</Link>
            </li>
          );
        })}
      </ul>
    </LegalDocument>
  );
}
