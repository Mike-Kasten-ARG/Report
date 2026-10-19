import { defineConfig, devices } from "@playwright/test";
import { hasLiveE2eEnv, liveE2eSkipReason, readBaseUrl } from "./env";

const enabled = hasLiveE2eEnv();
const baseURL = readBaseUrl() || "http://127.0.0.1:3000";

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
  use: {
    baseURL: baseURL,
    ignoreHTTPSErrors: true,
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
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "smoke",
      testMatch: /smoke\.spec\.ts/,
      dependencies: enabled ? ["setup"] : [],
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
