import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { cookies } from "next/headers";
import Script from "next/script";
import "./globals.css";
import AppSessionShell from "./components/AppSessionShell";
import { THEME_BOOTSTRAP_SCRIPT, THEME_COOKIE } from "./lib/theme/apply";
import { normalizeThemeId } from "./lib/theme/schemes";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#1a1024",
};

export const metadata: Metadata = {
  title: "Ask Mike BI",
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
  const cookieTheme = cookies().get(THEME_COOKIE)?.value;
  const themeId = normalizeThemeId(cookieTheme);

  return (
    <html lang="en" data-theme={themeId} suppressHydrationWarning>
      <body>
        <Script id="mcubed-theme-bootstrap" strategy="beforeInteractive">
          {THEME_BOOTSTRAP_SCRIPT}
        </Script>
        <Suspense fallback={null}>
          <AppSessionShell>{children}</AppSessionShell>
        </Suspense>
      </body>
    </html>
  );
}
