import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Sign in · MCubed BI",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
