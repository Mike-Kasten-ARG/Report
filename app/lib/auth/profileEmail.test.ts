import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { gatedProductIdForPath, sessionCanAccessProductPath } from "../products";
import { allowsMasterNoTenantApi } from "./masterNoTenantApi";
import {
  PROFILE_EMAIL_DEMO_ERROR,
  PROFILE_EMAIL_SELECT_TENANT_ERROR,
  profileEmailPatchSaveMessage,
  sessionCanEditProfileEmail,
} from "./profileEmailErrors";
import { PROFILE_EMAIL_API, PROFILE_HREF } from "./profileHref";
import {
  SELF_EMAIL_PASSWORD_INCORRECT,
  SELF_EMAIL_PASSWORD_REQUIRED,
  SELF_EMAIL_RATE_LIMITED,
} from "./userEmail";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test("profile and /api/me/email are shared-auth, not a masterNoTenant write exemption", function () {
  assert.equal(PROFILE_HREF, "/profile");
  assert.equal(PROFILE_EMAIL_API, "/api/me/email");
  assert.equal(gatedProductIdForPath("/profile"), null);
  assert.equal(gatedProductIdForPath("/api/me/email"), null);
  assert.equal(gatedProductIdForPath("/api/me"), "bi");
  assert.equal(sessionCanAccessProductPath({ isMaster: false, allowedProducts: ["crm"] }, "/profile"), true);
  assert.equal(sessionCanAccessProductPath({ isMaster: false, allowedProducts: ["crm"] }, "/api/me/email"), true);
  const products = read("app/lib/products.ts");
  assert.match(products, /"\/api\/me\/email"/);
  assert.doesNotMatch(products, /"\/api\/me"(?!\/)/);
  assert.equal(allowsMasterNoTenantApi({ isMaster: true, method: "GET", path: "/api/me/email" }), true);
  assert.equal(allowsMasterNoTenantApi({ isMaster: true, method: "PATCH", path: "/api/me/email" }), false);
  const helper = read("app/lib/auth/masterNoTenantApi.ts");
  assert.doesNotMatch(helper, /PATCH/);
  assert.match(helper, /\{ method: "GET", path: "\/api\/me\/email" \}/);
});

test("profile PATCH UI maps 401/429/403 to curated copy", function () {
  assert.equal(profileEmailPatchSaveMessage(401, SELF_EMAIL_PASSWORD_INCORRECT), SELF_EMAIL_PASSWORD_INCORRECT);
  assert.equal(profileEmailPatchSaveMessage(401, SELF_EMAIL_PASSWORD_REQUIRED), SELF_EMAIL_PASSWORD_REQUIRED);
  assert.equal(profileEmailPatchSaveMessage(401, "crypt failed AUTH_CRYPT"), SELF_EMAIL_PASSWORD_INCORRECT);
  assert.equal(profileEmailPatchSaveMessage(429, SELF_EMAIL_RATE_LIMITED), SELF_EMAIL_RATE_LIMITED);
  assert.equal(profileEmailPatchSaveMessage(403, "Forbidden"), PROFILE_EMAIL_DEMO_ERROR);
  assert.equal(profileEmailPatchSaveMessage(403, "Select a tenant"), PROFILE_EMAIL_SELECT_TENANT_ERROR);
});

test("profile page, form, and menus exist with a password field", function () {
  const page = read("app/profile/page.tsx");
  const form = read("app/components/ProfileEmailForm.tsx");
  const auth = read("app/components/SidebarAuth.tsx");
  const crm = read("app/components/CrmChrome.tsx");
  assert.match(page, /Account/);
  assert.match(page, /Profile/);
  assert.match(page, /This email is where Ask Mike sends conversations when you choose Send to me\./);
  assert.match(form, /Current password/);
  assert.match(form, /type="password"/);
  assert.match(form, /PROFILE_EMAIL_API/);
  assert.match(form, /method:\s*"PATCH"/);
  assert.match(auth, /PROFILE_HREF/);
  assert.match(auth, />\s*Profile\s*</);
  assert.match(auth, /sessionCanEditProfileEmail/);
  assert.match(crm, /PROFILE_HREF/);
  assert.match(crm, />\s*Profile\s*</);
  assert.match(crm, /sessionCanEditProfileEmail/);
  assert.match(page, /sessionCanEditProfileEmail/);
  assert.match(page, /PROFILE_EMAIL_DEMO_ERROR/);
  assert.equal(sessionCanEditProfileEmail({ forceDemo: true, username: "Demo" }), false);
  assert.equal(sessionCanEditProfileEmail({ username: "pat" }), true);
});
