import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  applyCrmPreviewToScope,
  canSwitchCrmRole,
  CRM_PREVIEW_CHOICES,
  CRM_PREVIEW_OWNERS_COOKIE,
  CRM_PREVIEW_ROLE_COOKIE,
  crmPreviewChoiceById,
  matchCrmPreviewChoice,
  parseCrmPreviewOwners,
  parseCrmPreviewRole,
} from "./rolePreview";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("only Master / admin can switch CRM preview roles", function () {
  assert.equal(canSwitchCrmRole({ isMaster: true }), true);
  assert.equal(canSwitchCrmRole({ role: "master" }), true);
  assert.equal(canSwitchCrmRole({ role: "manager" }), false);
  assert.equal(canSwitchCrmRole({ role: "salesperson" }), false);
  assert.equal(canSwitchCrmRole({}), false);
});

test("preview choices cover salesperson H/Ct/Sb, manager team, and admin all", function () {
  const ids = CRM_PREVIEW_CHOICES.map(function (choice) {
    return choice.id;
  });
  assert.deepEqual(ids, ["live", "sales-h", "sales-ct", "sales-sb", "manager", "admin"]);
  assert.equal(parseCrmPreviewRole("salesperson"), "salesperson");
  assert.equal(parseCrmPreviewRole("admin"), "master");
  assert.equal(parseCrmPreviewRole("live"), "");
  assert.deepEqual(parseCrmPreviewOwners("H,Ct,Sb"), ["H", "Ct", "Sb"]);
  assert.equal(crmPreviewChoiceById("sales-h").label, "Salesperson · H");
  assert.equal(matchCrmPreviewChoice("manager", ["H", "Ct", "Sb"]).id, "manager");
  assert.equal(matchCrmPreviewChoice("master", []).id, "admin");
  assert.equal(matchCrmPreviewChoice("", []).id, "live");
});

test("preview scope: salesperson assigned, manager team, admin all — no Master owner", function () {
  const live = { role: "master" as const, salesmanKeys: null, customerNums: null };
  const sales = applyCrmPreviewToScope({
    live: live,
    canSwitch: true,
    previewRole: "salesperson",
    previewOwners: ["H"],
  });
  assert.equal(sales.preview, true);
  assert.equal(sales.needsCustomerNums, true);
  assert.equal(sales.scope.role, "salesperson");
  assert.deepEqual(sales.scope.salesmanKeys, ["H"]);

  const manager = applyCrmPreviewToScope({
    live: live,
    canSwitch: true,
    previewRole: "manager",
    previewOwners: ["H", "Ct", "Sb"],
  });
  assert.equal(manager.scope.role, "manager");
  assert.deepEqual(manager.scope.salesmanKeys, ["H", "Ct", "Sb"]);

  const admin = applyCrmPreviewToScope({
    live: live,
    canSwitch: true,
    previewRole: "master",
    previewOwners: [],
  });
  assert.equal(admin.scope.role, "master");
  assert.equal(admin.scope.salesmanKeys, null);
  assert.equal(admin.needsCustomerNums, false);

  const blocked = applyCrmPreviewToScope({
    live: { role: "salesperson", salesmanKeys: ["CT"], customerNums: [] },
    canSwitch: false,
    previewRole: "master",
  });
  assert.equal(blocked.preview, false);
  assert.equal(blocked.scope.role, "salesperson");
});

test("CRM chrome mounts the Master-only role switch and applies preview in accountsAuth", function () {
  const chrome = read("app/components/CrmChrome.tsx");
  const switcher = read("app/components/crm/CrmRoleSwitch.tsx");
  const apply = read("app/lib/crm/rolePreviewApply.ts");
  const auth = read("app/lib/crm/accountsAuth.ts");
  const preview = read("app/lib/crm/rolePreview.ts");
  assert.match(chrome, /CrmRoleSwitch/);
  assert.match(switcher, /crm-role-switch/);
  assert.match(switcher, /canSwitchCrmRole/);
  assert.match(apply, /loadSoCustomerNums/);
  assert.match(apply, /from "\.\.\/auth\/crmAcl"/);
  assert.match(apply, /nteCompanyTagForBook/);
  assert.match(auth, /applyStoredCrmPreview/);
  assert.match(auth, /from "\.\.\/auth\/crmAcl"/);
  assert.match(preview, /askmike-crm-preview-role/);
  assert.match(preview, /askmike-crm-preview-owners/);
  assert.doesNotMatch(chrome + switcher + apply + preview, /commission/i);
  assert.doesNotMatch(apply, /CREATE TABLE/i);
  assert.doesNotMatch(apply, /ALTER TABLE/i);
  assert.doesNotMatch(apply + preview, /Hermes/);
});
