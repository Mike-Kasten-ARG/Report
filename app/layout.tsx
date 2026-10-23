import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { cookies } from "next/headers";
import Script from "next/script";
import "./globals.css";
import { auth } from "../auth";
import AppShell from "./components/AppShell";
import { isForcedDemoUser } from "./lib/demo/forceFlag";
import { DEMO_COOKIE, parseDemoFlag } from "./lib/demo/persist";
import { APPEARANCE_BOOTSTRAP_SCRIPT } from "./lib/theme/appearance";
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
      { url: "/brand/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico" },
    ],
    shortcut: "/brand/favicon.svg",
    apple: "/brand/favicon.svg",
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = cookies();
  const cookieTheme = cookieStore.get(THEME_COOKIE)?.value;
  const themeId = normalizeThemeId(cookieTheme);
  const session = await auth();
  const initialDemoMode =
    isForcedDemoUser(session && session.user) || parseDemoFlag(cookieStore.get(DEMO_COOKIE)?.value);

  return (
    <html lang="en" data-theme="dark" data-color-scheme={themeId} suppressHydrationWarning>
      <body>
        <Script id="askmike-theme-bootstrap" strategy="beforeInteractive">
          {APPEARANCE_BOOTSTRAP_SCRIPT}
        </Script>
        <Script id="mcubed-theme-bootstrap" strategy="beforeInteractive">
          {THEME_BOOTSTRAP_SCRIPT}
        </Script>
        <Suspense fallback={null}>
          <AppShell initialDemoMode={initialDemoMode}>{children}</AppShell>
        </Suspense>
      </body>
    </html>
  );
}
