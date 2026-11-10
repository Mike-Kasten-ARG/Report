import { defineConfig, devices } from "@playwright/test";
import {
  assertLiveConfigIfRequested,
  browserContextDefaults,
  hasLiveE2eEnv,
  liveE2eSkipReason,
  readBaseUrl,
  readViewports,
} from "./env";

assertLiveConfigIfRequested();

const enabled = hasLiveE2eEnv();
const baseURL = readBaseUrl() || "http://127.0.0.1:3000";
const viewports = readViewports();

if (!enabled) {
  console.log("playwright skip: " + liveE2eSkipReason());
}

const projects: Array<{
  name: string;
  testMatch: RegExp;
  dependencies?: string[];
  use: Record<string, unknown>;
}> = [
  {
    name: "setup",
    testMatch: /auth\.setup\.ts/,
    use: { ...devices["Desktop Chrome"], ...browserContextDefaults() },
  },
];

for (let i = 0; i < viewports.length; i++) {
  const width = viewports[i];
  if (width < 500) {
    projects.push({
      name: "mobile-" + width,
      testMatch: /smoke\.spec\.ts/,
      dependencies: enabled ? ["setup"] : [],
      use: {
        ...browserContextDefaults(),
        viewport: { width: width, height: 860 },
        isMobile: true,
        hasTouch: true,
        userAgent: devices["iPhone SE"].userAgent,
      },
    });
  } else {
    projects.push({
      name: "desktop-" + width,
      testMatch: /smoke\.spec\.ts/,
      dependencies: enabled ? ["setup"] : [],
      use: {
        ...devices["Desktop Chrome"],
        ...browserContextDefaults(),
        viewport: { width: width, height: 900 },
      },
    });
  }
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
    ...browserContextDefaults(),
    baseURL: baseURL,
    trace: "off",
    video: "off",
    screenshot: "off",
    actionTimeout: 20_000,
    navigationTimeout: 60_000,
  },
  projects: projects,
});
