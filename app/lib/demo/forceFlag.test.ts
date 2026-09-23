import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_DEMO_USERNAME,
  DEMO_USERNAMES_ENV,
  canToggleDemoMode,
  isForcedDemoUser,
  isForcedDemoUsername,
  parseDemoUsernames,
} from "./forceFlag";

const root = process.cwd();

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("seeded demo username is always forced, plus DEMO_USERNAMES extras", function () {
  assert.equal(DEFAULT_DEMO_USERNAME, "demo");
  assert.deepEqual(parseDemoUsernames(""), ["demo"]);
  assert.deepEqual(parseDemoUsernames("customer, Partner"), ["demo", "customer", "partner"]);
  assert.equal(isForcedDemoUsername("demo", {}), true);
  assert.equal(isForcedDemoUsername("DEMO", {}), true);
  assert.equal(isForcedDemoUsername("pat", {}), false);
  assert.equal(isForcedDemoUsername("partner", { [DEMO_USERNAMES_ENV]: "partner" }), true);
});

test("is_demo / isDemo flag forces overlay without Master", function () {
  assert.equal(isForcedDemoUser({ isDemo: true, username: "pat" }), true);
  assert.equal(isForcedDemoUser({ is_demo: true, username: "pat" }), true);
  assert.equal(isForcedDemoUser({ isDemo: false, username: "demo" }), true);
  assert.equal(isForcedDemoUser({ isDemo: false, username: "pat" }), false);
  assert.equal(isForcedDemoUser(null), false);
});

test("forced demo users cannot toggle; masters still can", function () {
  assert.equal(canToggleDemoMode({ isMaster: true, username: "master" }), true);
  assert.equal(canToggleDemoMode({ is_master: true, username: "sam" }), true);
  assert.equal(canToggleDemoMode({ isMaster: true, isDemo: true, username: "demo" }), false);
  assert.equal(canToggleDemoMode({ isMaster: false, username: "demo" }), false);
  assert.equal(canToggleDemoMode({ isMaster: false, username: "pat" }), false);
});

test("force flag reuses session overlay — no second mapper, no NTE ALTER", function () {
  const overlay = read("app/lib/demo/overlay.ts");
  const auth = read("auth.ts");
  const authConfig = read("auth.config.ts");
  const users = read("app/lib/auth/users.ts");
  const controls = read("app/components/DemoModeControls.tsx");
  const hook = read("app/lib/demo/useDemoMode.ts");
  const sessionFlag = read("app/lib/demo/sessionFlag.ts");
  const seed = read("scripts/seed-demo-user.sql");
  const docs = read("docs/demo-mode.md");
  const legal = read("content/legal/README.md") + read("content/legal/privacy.md") + read("content/legal/terms.md");

  assert.match(overlay, /isForcedDemoUser/);
  assert.match(auth, /isForcedDemoUser/);
  assert.match(auth, /resolveSessionDemoMode/);
  assert.match(authConfig, /isDemo/);
  assert.match(users, /is_demo/);
  assert.match(hook, /canToggleDemoMode/);
  assert.match(sessionFlag, /isDemo/);
  assert.match(controls, /data-demo-forced/);
  assert.match(controls, /allowed \? <DemoToggle/);
  assert.match(seed, /username.*demo/i);
  assert.match(seed, /DemoMike2026!/);
  assert.match(seed, /Mike's Supply House/);
  assert.match(seed, /is_demo/);
  assert.doesNotMatch(seed, /ALTER\s+TABLE\s+public\.nte_/i);
  assert.match(docs, /shareable customer demo/i);
  assert.match(docs, /DemoMike2026!/);
  assert.match(docs, /Username \| `demo`/);
  assert.doesNotMatch(legal, /DemoMike2026/);
  assert.doesNotMatch(legal, /shareable customer demo login/i);
});
