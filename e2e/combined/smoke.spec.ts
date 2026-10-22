import { expect, test, type Page } from "@playwright/test";
import { existsSync } from "node:fs";
import { storageStatePath, pageUrl } from "../auth/ui";
import {
  browserContextDefaults,
  hasCredentials,
  hasLiveE2eEnv,
  isCombinedScopeView,
  liveE2eSkipReason,
  readBaseUrl,
  readBatch,
  readE2eEnv,
  readViews,
  viewTenantQuery,
  viewUser,
  type E2eViewId,
} from "../env";
import {
  EMPTY_RANKED_RE,
  NOTICE_HINT_RE,
  PICK_ONE_RE,
  RAW_ERROR_RE,
  TENANT_LABEL_RE,
  finalPathname,
  installWriteGuard,
  isApiPath,
  isDeniedPath,
  isLoginPath,
  looksLikeGlLock,
  shouldIgnoreConsole,
  unexpectedApiStatuses,
  type ApiCall,
  type WriteAttempt,
} from "./network";
import { artifactPath, ensureArtifactDir, screenshotBasename, writeConsoleLog, writeHar } from "./screenshot";
import { classifyScreen, screenSlug, smokeScreens, type ScreenDef, type ViewClass } from "./screens";
import {
  emptySummary,
  formatSmokeSummary,
  pendingNoticeError,
  pendingNoticesBlockExit,
  writeSmokeSummary,
  type SmokeOutcome,
} from "./summary";

const enabled = hasLiveE2eEnv();
const summary = emptySummary();

function record(outcome: SmokeOutcome): void {
  summary[outcome] += 1;
}

test.describe("combined coverage smoke", function () {
  test.skip(!enabled, liveE2eSkipReason() || "e2e env not set");

  const screens = smokeScreens();
  const views = readViews();
  const batch = readBatch();
  const envName = enabled ? readE2eEnv() : "prev";

  test.afterAll(function ({}, testInfo) {
    const line = formatSmokeSummary(summary);
    console.log(line);
    const viewport = (testInfo.project.use.viewport as { width?: number } | undefined)?.width || 1440;
    if (enabled) {
      const files = writeSmokeSummary(summary, envName, viewport);
      console.log("wrote " + files.json);
      console.log("wrote " + files.md);
    }
    if (pendingNoticesBlockExit(summary)) {
      throw new Error(pendingNoticeError(summary["expected-notice"]));
    }
  });

  for (let v = 0; v < views.length; v++) {
    const view = views[v];
    const user = viewUser(view);
    const tenant = viewTenantQuery(view);

    test.describe(view + " (" + user + ")", function () {
      test.skip(!hasCredentials(user), "no credentials env for " + user);

      for (let s = 0; s < screens.length; s++) {
        const screen = screens[s];
        const viewClass = classifyScreen(screen, view);

        test(screen.path + " [" + viewClass + "]", async function ({ browser, page: fixturePage }) {
          const statePath = storageStatePath(user);
          test.skip(!existsSync(statePath), "storage state missing for " + user + " (setup did not run)");

          const viewport = fixturePage.viewportSize() || { width: 1440, height: 900 };
          const writes: WriteAttempt[] = [];
          const origin = readBaseUrl();
          const context = await browser.newContext({
            ...browserContextDefaults(),
            baseURL: origin,
            storageState: statePath,
            viewport: viewport,
          });
          await installWriteGuard(context, writes, origin);
          const page = await context.newPage();
          const apiCalls: ApiCall[] = [];
          const consoleLines: string[] = [];

          page.on("response", function (res) {
            if (!isApiPath(res.url())) return;
            apiCalls.push({
              url: res.url(),
              method: res.request().method(),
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
            await gotoSettled(page, pageUrl(screen.path, tenant));
            const width = viewport.width;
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
                  request: { method: c.method, url: c.url },
                  response: { status: c.status },
                };
              })
            );
            let outcome: SmokeOutcome = "pass";
            try {
              outcome = await assertScreen(page, screen, view, viewClass, apiCalls, consoleLines, writes);
            } catch (err) {
              record("fail");
              throw err;
            }
            record(outcome);
            if (outcome === "expected-notice" || outcome === "na" || outcome === "blocked") {
              test.info().annotations.push({ type: outcome, description: screen.path });
              test.skip(true, outcome === "expected-notice" ? "EXPECTED-NOTICE (not a pass)" : outcome + " (not a pass)");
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
  viewClass: ViewClass,
  apiCalls: ApiCall[],
  consoleLines: string[],
  writes: WriteAttempt[]
): Promise<SmokeOutcome> {
  const body = (await page.locator("body").innerText().catch(function () {
    return "";
  })) || "";
  const noticeCount = await page
    .locator('[data-testid="pick-one-tenant"], [data-testid="mikes360-pick-one-tenant"]')
    .count();
  const hasNotice = noticeCount > 0 || (PICK_ONE_RE.test(body) && NOTICE_HINT_RE.test(body));
  const hasRaw = RAW_ERROR_RE.test(body);
  const path = finalPathname(page.url());

  if (writes.length) {
    expect(writes, writeFailMessage(writes)).toEqual([]);
  }

  expect(isLoginPath(path), "landed on " + path + " for " + screen.path + " (" + view + ")").toBeFalsy();

  if (viewClass === "blocked") {
    expect(
      looksLikeGlLock(body, path, apiCalls),
      "sales-rep GL lock not asserted on " + screen.path + " (url " + path + ")"
    ).toBeTruthy();
    return "blocked";
  }

  expect(
    isDeniedPath(path),
    "landed on " + path + " for " + screen.path + " (" + view + "); expected " + viewClass
  ).toBeFalsy();

  if (viewClass === "na") {
    return "na";
  }

  if (viewClass === "notice-expected") {
    expect(hasRaw, rawErrorMessage(screen, view, body)).toBeFalsy();
    expect(hasNotice, "expected PickOneTenantNotice on " + screen.path + " (" + view + ")").toBeTruthy();
    const bad = unexpectedApiStatuses(apiCalls, [400, 403]);
    expect(bad, apiFailMessage(bad)).toEqual([]);
    return "expected-notice";
  }

  expect(hasNotice, "Pick one tenant on combine screen " + screen.path + " (" + view + ") is FAIL").toBeFalsy();
  expect(hasRaw, rawErrorMessage(screen, view, body)).toBeFalsy();
  const bad = unexpectedApiStatuses(apiCalls, []);
  expect(bad, apiFailMessage(bad)).toEqual([]);
  const unexpectedConsole = consoleLines.filter(function (line) {
    return !shouldIgnoreConsole(line);
  });
  expect(unexpectedConsole, unexpectedConsole.join("\n")).toEqual([]);

  if (screen.tenantLabels && isCombinedScopeView(view) && !EMPTY_RANKED_RE.test(body)) {
    expect(
      TENANT_LABEL_RE.test(body),
      "combined page " + screen.path + " missing per-tenant labels (CPG · / BF ·)"
    ).toBeTruthy();
  }

  return "pass";
}

function rawErrorMessage(screen: ScreenDef, view: E2eViewId, body: string): string {
  const snippet = body.replace(/\s+/g, " ").slice(0, 240);
  return "raw error box on " + screen.path + " (" + view + "): " + snippet;
}

function apiFailMessage(calls: ApiCall[]): string {
  if (!calls.length) return "";
  return calls
    .map(function (c) {
      return c.method + " " + c.status + " " + c.url;
    })
    .join("\n");
}

function writeFailMessage(writes: WriteAttempt[]): string {
  return (
    "blocked non-GET/HEAD to app origin (prod-write guard): " +
    writes
      .map(function (w) {
        return w.method + " " + w.url;
      })
      .join("\n")
  );
}
