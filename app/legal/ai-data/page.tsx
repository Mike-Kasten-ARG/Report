import type { Metadata, Viewport } from "next";
import { CounselDocPage, counselDocMetadata, counselViewport } from "../CounselDocPage";

export const viewport: Viewport = counselViewport;

export function generateMetadata(): Metadata {
  return counselDocMetadata("ai-data");
}

export default function AiDataPage() {
  return <CounselDocPage slug="ai-data" />;
}
