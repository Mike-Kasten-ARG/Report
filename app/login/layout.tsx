import type { Metadata, Viewport } from "next";
import { AUTH_SUITE_NAME } from "../lib/brand";
import { LOGIN_GATE_TOKENS } from "../lib/theme/schemes";

export const metadata: Metadata = {
  title: "Sign in · " + AUTH_SUITE_NAME,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: LOGIN_GATE_TOKENS.dark,
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
