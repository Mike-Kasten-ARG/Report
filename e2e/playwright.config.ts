import { defineConfig, devices } from "@playwright/test";
import {
  assertLiveConfigIfRequested,
  hasLiveE2eEnv,
  liveE2eSkipReason,
  readBaseUrl,
  vercelBypassHeaders,
} from "./env";

assertLiveConfigIfRequested();

const enabled = hasLiveE2eEnv();
const baseURL = readBaseUrl() || "http://127.0.0.1:3000";
const bypass = vercelBypassHeaders();

if (!enabled) {
  console.log("playwright skip: " + liveE2eSkipReason());
}

export default defineConfig({
  testDir: "./combined",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  outputDir: "../e2e/artifacts/test-output",
  globalTeardown: "./combined/teardown.ts",
  use: {
    baseURL: baseURL,
    ignoreHTTPSErrors: false,
    extraHTTPHeaders: bypass,
    trace: "off",
    video: "off",
    screenshot: "off",
    actionTimeout: 20_000,
    navigationTimeout: 60_000,
  },
  projects: [
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
      use: { ...devices["Desktop Chrome"], ignoreHTTPSErrors: false },
    },
    {
      name: "desktop",
      testMatch: /smoke\.spec\.ts/,
      dependencies: enabled ? ["setup"] : [],
      use: {
        ...devices["Desktop Chrome"],
        ignoreHTTPSErrors: false,
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: "mobile",
      testMatch: /smoke\.spec\.ts/,
      dependencies: enabled ? ["setup"] : [],
      use: {
        viewport: { width: 400, height: 860 },
        isMobile: true,
        hasTouch: true,
        ignoreHTTPSErrors: false,
        userAgent: devices["iPhone SE"].userAgent,
      },
    },
  ],
});
