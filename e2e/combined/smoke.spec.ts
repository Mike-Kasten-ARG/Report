import { expect, test, type Page } from "@playwright/test";
import { existsSync } from "node:fs";
import { storageStatePath, pageUrl } from "../auth/ui";
import {
  hasCredentials,
  hasLiveE2eEnv,
  liveE2eSkipReason,
  readBaseUrl,
  readBatch,
  readE2eEnv,
  readViewports,
  readViews,
  viewTenantQuery,
  viewUser,
  type E2eViewId,
} from "../env";
import { isApiPath, NOTICE_HINT_RE, PICK_ONE_RE, RAW_ERROR_RE, shouldIgnoreConsole, unexpectedApiStatuses, type ApiCall } from "./network";
import { artifactPath, ensureArtifactDir, screenshotBasename, writeConsoleLog, writeHar } from "./screenshot";
import { screenSlug, smokeScreens, type ScreenDef } from "./screens";

const enabled = hasLiveE2eEnv();

test.describe("combined coverage smoke", function () {
  test.skip(!enabled, liveE2eSkipReason() || "e2e env not set");

  const screens = smokeScreens();
  const views = readViews();
  const viewports = readViewports();
  const batch = readBatch();
  const envName = readE2eEnv();

  for (let v = 0; v < views.length; v++) {
    const view = views[v];
    const user = viewUser(view);
    const tenant = viewTenantQuery(view);

    test.describe(view + " (" + user + ")", function () {
      test.skip(!hasCredentials(user), "no credentials env for " + user);

      for (let s = 0; s < screens.length; s++) {
        const screen = screens[s];
        if (screen.skipViews && screen.skipViews.indexOf(view) >= 0) continue;

        test(screen.path, async function ({ browser }) {
          const statePath = storageStatePath(user);
          test.skip(!existsSync(statePath), "storage state missing for " + user + " (setup did not run)");

          const context = await browser.newContext({
            baseURL: readBaseUrl(),
            storageState: statePath,
            ignoreHTTPSErrors: true,
            viewport: { width: viewports[0], height: viewports[0] < 500 ? 860 : 900 },
          });
          const page = await context.newPage();
          const apiCalls: ApiCall[] = [];
          const consoleLines: string[] = [];

          page.on("response", function (res) {
            if (!isApiPath(res.url())) return;
            apiCalls.push({
              url: res.url(),
              status: res.status(),
              startedDateTime: new Date().toISOString(),
            });
          });
          page.on("console", function (msg) {
            if (msg.type() !== "error") return;
            const text = msg.text();
            if (shouldIgnoreConsole(text)) return;
            consoleLines.push("[console.error] " + text);
          });
          page.on("pageerror", function (err) {
            consoleLines.push("[pageerror] " + String(err && err.message ? err.message : err));
          });

          try {
            for (let vp = 0; vp < viewports.length; vp++) {
              const width = viewports[vp];
              await page.setViewportSize({ width: width, height: width < 500 ? 860 : 900 });
              apiCalls.length = 0;
              consoleLines.length = 0;
              await gotoSettled(page, pageUrl(screen.path, tenant));
              const basename = screenshotBasename({
                batch: batch,
                env: envName,
                user: user,
                view: view,
                slug: screenSlug(screen.path, screen.slug),
                viewport: width,
              });
              const png = artifactPath(basename, ".png");
              ensureArtifactDir(png);
              await page.screenshot({ path: png, fullPage: true });
              writeConsoleLog(basename, consoleLines);
              writeHar(
                basename,
                apiCalls.map(function (c) {
                  return {
                    startedDateTime: c.startedDateTime,
                    request: { method: "GET", url: c.url },
                    response: { status: c.status },
                  };
                })
              );
              await assertScreen(page, screen, view, apiCalls, consoleLines);
            }
          } finally {
            await context.close();
          }
        });
      }
    });
  }
});

async function gotoSettled(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("load").catch(function () {});
  await page.waitForLoadState("networkidle", { timeout: 25000 }).catch(function () {});
  await page
    .locator(".ui-spinner, [role='status'] .ui-spinner")
    .first()
    .waitFor({ state: "hidden", timeout: 20000 })
    .catch(function () {});
}

async function assertScreen(
  page: Page,
  screen: ScreenDef,
  view: E2eViewId,
  apiCalls: ApiCall[],
  consoleLines: string[]
): Promise<void> {
  const body = (await page.locator("body").innerText().catch(function () {
    return "";
  })) || "";
  const noticeCount = await page
    .locator('[data-testid="pick-one-tenant"], [data-testid="mikes360-pick-one-tenant"]')
    .count();
  const hasNotice = noticeCount > 0 || (PICK_ONE_RE.test(body) && NOTICE_HINT_RE.test(body));
  const hasRaw = RAW_ERROR_RE.test(body);

  if (screen.expect === "notice") {
    expect(hasRaw, rawErrorMessage(screen, view, body)).toBeFalsy();
    expect(hasNotice, "expected PickOneTenantNotice on " + screen.path + " (" + view + ")").toBeTruthy();
    const bad = unexpectedApiStatuses(apiCalls, [400, 403]);
    expect(bad, apiFailMessage(bad)).toEqual([]);
    return;
  }

  expect(hasRaw, rawErrorMessage(screen, view, body)).toBeFalsy();
  const bad = unexpectedApiStatuses(apiCalls, []);
  expect(bad, apiFailMessage(bad)).toEqual([]);
  const unexpectedConsole = consoleLines.filter(function (line) {
    return !shouldIgnoreConsole(line);
  });
  expect(unexpectedConsole, unexpectedConsole.join("\n")).toEqual([]);
}

function rawErrorMessage(screen: ScreenDef, view: E2eViewId, body: string): string {
  const snippet = body.replace(/\s+/g, " ").slice(0, 240);
  return "raw error box on " + screen.path + " (" + view + "): " + snippet;
}

function apiFailMessage(calls: ApiCall[]): string {
  if (!calls.length) return "";
  return calls
    .map(function (c) {
      return c.status + " " + c.url;
    })
    .join("\n");
}
