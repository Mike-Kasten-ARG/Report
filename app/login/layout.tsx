import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign in · MCubed BI",
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
