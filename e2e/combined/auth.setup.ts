import { test as setup } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { loginWithCredentials, storageStatePath } from "../auth/ui";
import {
  hasCredentials,
  hasLiveE2eEnv,
  liveE2eSkipReason,
  readViews,
  viewUser,
  type E2eUserKey,
} from "../env";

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

setup("save storage state for configured users", async ({ page }, testInfo) => {
  testInfo.setTimeout(120000);
  setup.skip(!hasLiveE2eEnv(), liveE2eSkipReason());
  const users = usersForConfiguredViews();
  for (let i = 0; i < users.length; i++) {
    const user = users[i];
    if (!hasCredentials(user)) continue;
    const dest = storageStatePath(user);
    mkdirSync(dirname(dest), { recursive: true });
    await page.context().clearCookies();
    await loginWithCredentials(page, user);
    await page.context().storageState({ path: dest });
  }
});
