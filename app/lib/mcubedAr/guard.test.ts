import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { setSessionAuthForTests } from "../auth/sessionTenant";
import {
  canAccessMcubedArAdmin,
  requireMcubedArAdmin,
  setMcubedArAuthForTests,
  setMcubedArDemoCookieForTests,
} from "./guard";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

afterEach(function () {
  setMcubedArAuthForTests(null);
  setMcubedArDemoCookieForTests(undefined);
  setSessionAuthForTests(null);
});

test("canAccessMcubedArAdmin is master and not demo", function () {
  assert.equal(canAccessMcubedArAdmin({ isMaster: true, demoMode: false, forceDemo: false }), true);
  assert.equal(canAccessMcubedArAdmin({ isMaster: false, demoMode: false }), false);
  assert.equal(canAccessMcubedArAdmin({ isMaster: true, demoMode: true }), false);
  assert.equal(canAccessMcubedArAdmin({ isMaster: true, forceDemo: true, demoMode: false }), false);
  assert.equal(canAccessMcubedArAdmin({ isMaster: true, demoMode: false }, "1"), false);
  assert.equal(canAccessMcubedArAdmin({ isMaster: true, demoMode: false }, "0"), true);
  assert.equal(canAccessMcubedArAdmin({ username: "Demo", isMaster: false }), false);
});

test("requireMcubedArAdmin denies Master+demo-mode even when requireMasterAdmin would pass", async function () {
  setSessionAuthForTests(async function () {
    return {
      user: {
        userId: "master-1",
        username: "master",
        isMaster: true,
        forceDemo: false,
        demoMode: true,
      },
    };
  });
  setMcubedArAuthForTests(async function () {
    return {
      user: {
        userId: "master-1",
        username: "master",
        isMaster: true,
        forceDemo: false,
        demoMode: true,
      },
    };
  });
  const denied = await requireMcubedArAdmin();
  assert.equal(denied.ok, false);
  if (!denied.ok) assert.equal(denied.response.status, 403);

  setMcubedArDemoCookieForTests("1");
  setMcubedArAuthForTests(async function () {
    return {
      user: { userId: "master-1", username: "master", isMaster: true, forceDemo: false, demoMode: false },
    };
  });
  setSessionAuthForTests(async function () {
    return {
      user: { userId: "master-1", username: "master", isMaster: true, forceDemo: false, demoMode: false },
    };
  });
  const cookieDenied = await requireMcubedArAdmin();
  assert.equal(cookieDenied.ok, false);
});

test("nested /admin/ar layout awaits requireMcubedArAdminPage", function () {
  const layout = read("app/admin/ar/layout.tsx");
  const page = read("app/admin/ar/page.tsx");
  const index = read("app/lib/mcubedAr/index.ts");
  const guard = read("app/lib/mcubedAr/guard.ts");
  assert.match(layout, /export default async function AdminArLayout/);
  assert.match(layout, /await requireMcubedArAdminPage\(\)/);
  assert.match(layout, /from ["']\.\.\/\.\.\/lib\/mcubedAr["']/);
  assert.match(page, /await requireMcubedArAdminPage\(\)/);
  assert.match(index, /export \{ requireMcubedArAdmin, requireMcubedArAdminPage, canAccessMcubedArAdmin \}/);
  assert.match(guard, /export async function requireMcubedArAdminPage/);
  assert.match(guard, /export async function requireMcubedArAdmin/);
});
