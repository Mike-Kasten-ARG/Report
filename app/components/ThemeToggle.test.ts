import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("theme toggle lives in the user menu, not the mobile header", function () {
  const toggle = readFileSync(join(process.cwd(), "app/components/ThemeToggle.tsx"), "utf8");
  assert.match(toggle, /role="switch"/);
  assert.match(toggle, /aria-checked=\{light\}/);
  assert.match(toggle, /aria-label="Light theme"/);
  assert.match(toggle, /w-11/);
  assert.match(toggle, /translate-x-\[1\.35rem\]/);
  assert.match(toggle, /\{light \? "On" : "Off"\}/);
  assert.doesNotMatch(toggle, /bg-m-on-accent/);
  assert.doesNotMatch(toggle, /Use dark theme/);
  const auth = readFileSync(join(process.cwd(), "app/components/SidebarAuth.tsx"), "utf8");
  assert.match(auth, /<ThemeToggle \/>/);
  assert.match(auth, /<ThemeToggle compact \/>/);
  assert.match(auth, /overflow-x-hidden/);
  const sidebar = readFileSync(join(process.cwd(), "app/components/Sidebar.tsx"), "utf8");
  assert.doesNotMatch(sidebar, /ThemeToggle/);
  const collections = readFileSync(join(process.cwd(), "app/components/CollectionsShell.tsx"), "utf8");
  assert.doesNotMatch(collections, /ThemeToggle/);
  assert.match(collections, /SidebarAuth/);
});
