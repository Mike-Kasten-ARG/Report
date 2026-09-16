import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import AppShell from "./components/AppShell";

export const metadata: Metadata = {
  title: "MCubed BI",
  description: "Business Intelligence Dashboard",
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/mcubed-bi-logo.png", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: "/mcubed-bi-logo.png",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <Suspense fallback={null}>
          <AppShell>{children}</AppShell>
        </Suspense>
      </body>
    </html>
  );
}
