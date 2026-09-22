import type { Metadata, Viewport } from "next";
import { CounselDocPage, counselDocMetadata, counselViewport } from "../CounselDocPage";

export const viewport: Viewport = counselViewport;

export function generateMetadata(): Metadata {
  return counselDocMetadata("msa");
}

export default function MsaPage() {
  return <CounselDocPage slug="msa" />;
}
