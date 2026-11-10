import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { contrastRatio, LIGHT_HIERARCHY, LIGHT_THEME_TOKENS, DARK_THEME_TOKENS } from "../theme/appearance";
import {
  PROFILE_EMAIL_DEMO_ERROR,
  PROFILE_EMAIL_SAVE_UNAVAILABLE,
  PROFILE_EMAIL_SELECT_TENANT_ERROR,
  profileEmailPatch403Message,
  profileEmailPatchSaveMessage,
} from "./profileEmailErrors";
import {
  SELF_EMAIL_PASSWORD_INCORRECT,
  SELF_EMAIL_PASSWORD_REQUIRED,
  SELF_EMAIL_RATE_LIMITED,
  SELF_EMAIL_SAVE_UNAVAILABLE,
} from "./userEmail";

test("profile PATCH 403 uses demo copy only for Forbidden, else select-a-tenant", function () {
  assert.equal(PROFILE_EMAIL_DEMO_ERROR, "Ask Mike cannot change email for this login.");
  assert.equal(PROFILE_EMAIL_SELECT_TENANT_ERROR, "Couldn't save: select a tenant first.");
  assert.equal(profileEmailPatch403Message("Forbidden"), PROFILE_EMAIL_DEMO_ERROR);
  assert.equal(profileEmailPatch403Message("Select a tenant"), PROFILE_EMAIL_SELECT_TENANT_ERROR);
  assert.equal(profileEmailPatch403Message("Forbidden tenant"), PROFILE_EMAIL_SELECT_TENANT_ERROR);
  assert.equal(profileEmailPatch403Message(""), PROFILE_EMAIL_SELECT_TENANT_ERROR);
  assert.equal(profileEmailPatch403Message(undefined), PROFILE_EMAIL_SELECT_TENANT_ERROR);

  const form = readFileSync(join(process.cwd(), "app/components/ProfileEmailForm.tsx"), "utf8");
  assert.match(form, /profileEmailPatchSaveMessage\(res\.status, data\.error\)/);
  assert.doesNotMatch(form, /if \(res\.status === 403\) \{\s*setError\(DEMO_ERROR\)/);
});

test("profile PATCH save errors stay inline and do not use This page could not load", function () {
  assert.equal(profileEmailPatchSaveMessage(401, SELF_EMAIL_PASSWORD_REQUIRED), SELF_EMAIL_PASSWORD_REQUIRED);
  assert.equal(profileEmailPatchSaveMessage(401, SELF_EMAIL_PASSWORD_INCORRECT), SELF_EMAIL_PASSWORD_INCORRECT);
  assert.equal(SELF_EMAIL_RATE_LIMITED, "Too many attempts. Try again later.");
  assert.equal(profileEmailPatchSaveMessage(429, SELF_EMAIL_RATE_LIMITED), SELF_EMAIL_RATE_LIMITED);
  assert.equal(profileEmailPatchSaveMessage(429, "anything"), "anything");
  assert.equal(profileEmailPatchSaveMessage(503, SELF_EMAIL_SAVE_UNAVAILABLE), PROFILE_EMAIL_SAVE_UNAVAILABLE);
  assert.equal(profileEmailPatchSaveMessage(403, "Forbidden"), PROFILE_EMAIL_DEMO_ERROR);
  assert.equal(profileEmailPatchSaveMessage(403, "Select a tenant"), PROFILE_EMAIL_SELECT_TENANT_ERROR);

  const form = readFileSync(join(process.cwd(), "app/components/ProfileEmailForm.tsx"), "utf8");
  const chrome = readFileSync(join(process.cwd(), "app/lib/auth/askMikeAdmin.ts"), "utf8");
  assert.match(chrome, /ASK_MIKE_ADMIN_ERROR_TITLE = "This page could not load"/);
  assert.match(form, /data-testid="profile-email-save-error"/);
  assert.match(form, /<AskMikeAdminErrorState error=\{loadError\}/);
  assert.doesNotMatch(form, /<AskMikeAdminErrorState error=\{error\}/);
});

test("profile email success notice uses alert-ok and meets WCAG AA in Light and Dark", function () {
  const form = readFileSync(join(process.cwd(), "app/components/ProfileEmailForm.tsx"), "utf8");
  assert.match(form, /text-alert-ok/);
  assert.doesNotMatch(form, /text-emerald-300/);
  const lightOk = LIGHT_HIERARCHY["alert-ok"].hex;
  assert.ok(contrastRatio(lightOk, LIGHT_THEME_TOKENS.card) >= 4.5, "light success on card");
  assert.ok(contrastRatio(lightOk, LIGHT_THEME_TOKENS.dark) >= 4.5, "light success on page");
  const darkOk = "#4ade80";
  assert.ok(contrastRatio(darkOk, DARK_THEME_TOKENS.card) >= 4.5, "dark success on card");
  assert.ok(contrastRatio(darkOk, DARK_THEME_TOKENS.dark) >= 4.5, "dark success on page");
});
