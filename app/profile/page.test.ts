import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { PROFILE_EMAIL_API, PROFILE_HREF } from "../lib/auth/userEmail";

const root = process.cwd();

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("profile page is a self-serve email form styled like admin pages", function () {
  const page = read("app/profile/page.tsx");
  const form = read("app/components/ProfileEmailForm.tsx");
  const route = read("app/api/me/email/route.ts");
  const crm = read("app/components/CrmChrome.tsx");
  const auth = read("app/components/SidebarAuth.tsx");
  const send = read("app/components/AskMikeSendToMe.tsx");

  assert.equal(PROFILE_HREF, "/profile");
  assert.equal(PROFILE_EMAIL_API, "/api/me/email");
  assert.match(page, /Account/);
  assert.match(page, /Profile/);
  assert.match(page, /This email is where Ask Mike sends conversations when you choose Send to me\./);
  assert.match(page, /text-m-text/);
  assert.match(page, /<ProfileEmailForm/);
  assert.match(form, /card-shell/);
  assert.match(form, /Identity/);
  assert.match(form, /Current:/);
  assert.match(form, /No email on file/);
  assert.match(form, /Stored lowercase\. Leave blank to clear\./);
  assert.match(form, />\s*Save\s*</);
  assert.match(form, />\s*Clear\s*</);
  assert.match(form, /Email saved\./);
  assert.match(form, /Email cleared\./);
  assert.match(form, /Couldn't save email\./);
  assert.match(form, /profileEmailPatchSaveMessage/);
  const patch403 = read("app/lib/auth/profileEmailErrors.ts");
  assert.match(patch403, /Ask Mike cannot change email for this login\./);
  assert.match(patch403, /Couldn't save: select a tenant first\./);
  assert.match(form, /Failed to load email/);
  assert.match(form, /method: "PATCH"/);
  assert.match(form, /PROFILE_EMAIL_API/);
  assert.match(form, /JSON\.stringify\(\{ email: nextEmail, password: password \}\)/);
  assert.match(form, /Current password/);
  assert.match(form, /autoComplete="current-password"/);
  assert.match(form, /text-alert-ok/);
  assert.doesNotMatch(form, /text-emerald-300/);
  assert.match(form, /data-testid="profile-email-save-error"/);
  assert.doesNotMatch(form, /<AskMikeAdminErrorState error=\{error\}/);
  assert.match(route, /verifySelfEmailPassword/);
  assert.match(route, /selfEmailOriginAllowed/);
  assert.match(route, /commitSelfEmailChange/);
  assert.match(route, /notifyOldAddressOfEmailChange/);
  assert.match(route, /trustedClientIp/);
  assert.match(route, /hashClientIp/);
  assert.doesNotMatch(route, /console\.(log|info|debug|error)\([^)]*password/);
  assert.doesNotMatch(form, /console\.(log|info|debug|error)\([^)]*password/);
  assert.doesNotMatch(form, /userId|targetUserId|recipients/);
  assert.match(form, /adminUserEmailFieldError/);
  assert.match(route, /export async function PATCH/);
  assert.match(route, /decideSelfUserEmailWrite/);
  assert.doesNotMatch(route, /auditUserEmailChange/);
  const rate = read("app/lib/auth/selfEmailRateLimit.ts");
  assert.match(rate, /pg_advisory_xact_lock/);
  assert.match(rate, /x-forwarded-for/);
  assert.match(rate, /SELF_EMAIL_REAUTH_USER_MAX = 5/);
  assert.match(rate, /SELF_EMAIL_REAUTH_IP_MAX = 20/);
  assert.doesNotMatch(rate, /ALTER TABLE/);
  assert.doesNotMatch(rate, /NTE_[A-Z0-9_]+/);
  assert.match(auth, /PROFILE_HREF/);
  assert.match(crm, /PROFILE_HREF/);
  assert.match(send, /href=\{PROFILE_HREF\}/);
  assert.doesNotMatch(page, /ALTER TABLE|NTE_/);
  assert.doesNotMatch(form, /ALTER TABLE|NTE_/);
  assert.doesNotMatch(route, /ALTER TABLE|NTE_/);
});
