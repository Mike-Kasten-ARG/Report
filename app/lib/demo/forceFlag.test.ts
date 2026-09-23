import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_DEMO_USERNAME,
  DEMO_USERNAMES_ENV,
  SEEDED_DEMO_USERNAME,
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
  assert.equal(SEEDED_DEMO_USERNAME, "Demo");
  assert.deepEqual(parseDemoUsernames(""), ["demo"]);
  assert.deepEqual(parseDemoUsernames("customer, Partner"), ["demo", "customer", "partner"]);
  assert.equal(isForcedDemoUsername("demo", {}), true);
  assert.equal(isForcedDemoUsername("DEMO", {}), true);
  assert.equal(isForcedDemoUsername("Demo", {}), true);
  assert.equal(isForcedDemoUsername("pat", {}), false);
  assert.equal(isForcedDemoUsername("partner", { [DEMO_USERNAMES_ENV]: "partner" }), true);
});

test("forceDemo flag forces overlay without Master", function () {
  assert.equal(isForcedDemoUser({ forceDemo: true, username: "pat" }), true);
  assert.equal(isForcedDemoUser({ force_demo: true, username: "pat" }), true);
  assert.equal(isForcedDemoUser({ forceDemo: false, username: "demo" }), true);
  assert.equal(isForcedDemoUser({ forceDemo: false, username: "pat" }), false);
  assert.equal(isForcedDemoUser(null), false);
});

test("forced demo users cannot toggle; masters still can", function () {
  assert.equal(canToggleDemoMode({ isMaster: true, username: "master" }), true);
  assert.equal(canToggleDemoMode({ is_master: true, username: "sam" }), true);
  assert.equal(canToggleDemoMode({ isMaster: true, forceDemo: true, username: "demo" }), false);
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
  const types = read("types/next-auth.d.ts");
  const seed = read("scripts/seed-demo-user.sql");
  const rotate = read("scripts/README-demo-login.md");
  const docs = read("docs/demo-mode.md");
  const legal = read("content/legal/README.md") + read("content/legal/privacy.md") + read("content/legal/terms.md");
  const letterhead = read("app/components/collections/LetterheadSettingsForm.tsx");

  assert.match(overlay, /isForcedDemoUser/);
  assert.match(overlay, /forceDemo/);
  assert.match(auth, /isForcedDemoUser/);
  assert.match(auth, /resolveSessionDemoMode/);
  assert.match(auth, /forceDemo/);
  assert.match(authConfig, /forceDemo/);
  assert.match(types, /forceDemo/);
  assert.doesNotMatch(types, /isDemo:/);
  assert.match(users, /force_demo/);
  assert.doesNotMatch(users, /is_demo/);
  assert.match(seed, /force_demo/);
  assert.doesNotMatch(seed, /is_demo/);
  assert.match(hook, /canToggleDemoMode/);
  assert.match(hook, /locked:\s*forced/);
  assert.match(sessionFlag, /forceDemo/);
  assert.match(controls, /data-demo-forced/);
  assert.match(controls, /showToggle \? <DemoToggle/);
  assert.match(controls, /if \(!allowed \|\| locked\) return null/);
  assert.match(seed, /username.*Demo/i);
  assert.match(seed, /AskMike123/);
  assert.match(seed, /Mike's Supply House/);
  assert.match(rotate, /AskMike123/);
  assert.match(rotate, /forceDemo/);
  assert.doesNotMatch(seed, /ALTER\s+TABLE\s+public\.nte_/i);
  assert.match(docs, /shareable customer demo/i);
  assert.match(docs, /AskMike123/);
  assert.match(docs, /Username \| `Demo`/);
  assert.doesNotMatch(legal, /AskMike123/);
  assert.doesNotMatch(legal, /shareable customer demo login/i);
  assert.match(letterhead, /canToggleDemo \? " Turn Demo off to edit the real sender\." : ""/);
  assert.match(hook, /if \(!allowed \|\| forced\) return/);
});
