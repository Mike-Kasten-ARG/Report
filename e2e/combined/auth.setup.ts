import { test as setup } from "@playwright/test";
import { apiLogin, playwrightCookiesFromJar } from "../auth/api";
import { saveStorageState, storageStatePath } from "../auth/ui";
import {
  browserContextDefaults,
  hasCredentials,
  hasLiveE2eEnv,
  liveE2eSkipReason,
  readBaseUrl,
  readViews,
  viewUser,
  type E2eUserKey,
} from "../env";
import { installWriteGuard, type WriteAttempt } from "./network";

function usersForConfiguredViews(): E2eUserKey[] {
  const views = readViews();
  const out: E2eUserKey[] = [];
  for (let i = 0; i < views.length; i++) {
    const user = viewUser(views[i]);
    if (out.indexOf(user) < 0) out.push(user);
  }
  if (out.indexOf("mt_cpg_bf") < 0) out.push("mt_cpg_bf");
  return out;
}

setup("save storage state for configured users", async ({ browser }, testInfo) => {
  testInfo.setTimeout(120000);
  setup.skip(!hasLiveE2eEnv(), liveE2eSkipReason());
  const writes: WriteAttempt[] = [];
  const origin = readBaseUrl();
  const context = await browser.newContext({
    ...browserContextDefaults(),
    baseURL: origin,
  });
  try {
    const users = usersForConfiguredViews();
    for (let i = 0; i < users.length; i++) {
      const user = users[i];
      if (!hasCredentials(user)) continue;
      const dest = storageStatePath(user);
      await context.clearCookies();
      const session = await apiLogin(user);
      await context.addCookies(playwrightCookiesFromJar(session.jar, origin));
      await saveStorageState(context, dest);
    }
    await installWriteGuard(context, writes, origin);
    if (writes.length) {
      throw new Error(
        "blocked non-GET/HEAD to app origin during setup: " +
          writes
            .map(function (w) {
              return w.method + " " + w.url;
            })
            .join(", ")
      );
    }
  } finally {
    await context.close();
  }
});
