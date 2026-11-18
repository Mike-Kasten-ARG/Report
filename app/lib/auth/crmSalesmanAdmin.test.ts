import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import {
  CRM_SALESMAN_ADMIN_HREF,
  describeMappingBook,
  filterAssignableInformCodes,
  firstAssignableInformCode,
  mergeAvailableSlsman,
  planEmptyTenantSeed,
  planUserMappings,
} from "./crmSalesmanAdmin";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("plan master mapping always stores slsman=*", function () {
  const planned = planUserMappings({ role: "master", slsmanCodes: ["CT"], availableSlsman: ["CT"] });
  assert.deepEqual(planned, { ok: true, rows: [{ slsman: "*", role: "master" }] });
});

test("plan manager uses a real Inform code and never *", function () {
  const picked = planUserMappings({ role: "manager", slsmanCodes: ["GL"], availableSlsman: ["CT", "GL"] });
  assert.deepEqual(picked, { ok: true, rows: [{ slsman: "GL", role: "manager" }] });
  const fallback = planUserMappings({ role: "manager", slsmanCodes: [], availableSlsman: ["CT", "DMB"] });
  assert.deepEqual(fallback, { ok: true, rows: [{ slsman: "CT", role: "manager" }] });
  const none = planUserMappings({ role: "manager", slsmanCodes: ["*"], availableSlsman: [] });
  assert.equal(none.ok, false);
});

test("plan salesperson requires live Inform codes and rejects invented ones", function () {
  const ok = planUserMappings({ role: "salesperson", slsmanCodes: ["CT", "ct", "FAKE"], availableSlsman: ["CT", "DMB"] });
  assert.deepEqual(ok, { ok: true, rows: [{ slsman: "CT", role: "salesperson" }] });
  const missing = planUserMappings({ role: "salesperson", slsmanCodes: ["ZZ"], availableSlsman: ["CT"] });
  assert.equal(missing.ok, false);
  const empty = planUserMappings({ role: "salesperson", slsmanCodes: [], availableSlsman: ["CT"] });
  assert.equal(empty.ok, false);
});

test("empty-tenant seed only assigns master wildcard — never fake slsman", function () {
  const skipped = planEmptyTenantSeed({
    existingCount: 2,
    users: [{ id: "u1", isMaster: true }],
  });
  assert.deepEqual(skipped, { seeded: false, rows: [] });
  const seeded = planEmptyTenantSeed({
    existingCount: 0,
    users: [
      { id: "u1", isMaster: true },
      { id: "u2", isMaster: false },
      { id: "u1", isMaster: true },
    ],
  });
  assert.deepEqual(seeded, {
    seeded: true,
    rows: [{ userId: "u1", slsman: "*", role: "master" }],
  });
});

test("available Inform codes merge NTE + assigned and drop *", function () {
  assert.deepEqual(filterAssignableInformCodes(["CT", "*", "xx"], ["CT", "GL"]), ["CT"]);
  assert.equal(firstAssignableInformCode(["*", "  ", "DMB"]), "DMB");
  assert.deepEqual(mergeAvailableSlsman(["CT"], ["*", "DMB", "ct"]), ["CT", "DMB"]);
  assert.equal(describeMappingBook([{ slsman: "CT", role: "manager" }]), "Manager · full tenant");
  assert.equal(describeMappingBook([{ slsman: "*", role: "manager" }]), "Manager · full tenant");
  assert.equal(describeMappingBook([{ slsman: "*", role: "master" }]), "Master · full tenant");
  assert.equal(describeMappingBook([{ slsman: "CT", role: "salesperson" }]), "Salesperson · CT");
  assert.equal(describeMappingBook([{ slsman: "*", role: "salesperson" }]), "Salesperson · no Inform codes");
});

test("admin UI lives under Master Settings and does not rewrite book-scope store", function () {
  const admin = read("app/lib/auth/crmSalesmanAdmin.ts");
  const adminStore = read("app/lib/auth/crmSalesmanAdminStore.ts");
  const store = read("app/lib/auth/crmRolesStore.ts");
  const route = read("app/api/master-settings/crm-salesman/route.ts");
  const page = read("app/master-settings/crm-salesman/page.tsx");
  assert.equal(CRM_SALESMAN_ADMIN_HREF, "/master-settings/crm-salesman");
  assert.match(adminStore, /FROM public\.nte_so_h/);
  assert.match(adminStore, /FROM public\.nte_invoice_h/);
  assert.match(adminStore, /setupError: ok \? null : CRM_ROLES_SETUP_PUBLIC/);
  assert.doesNotMatch(adminStore, /setupError: ok \? null : crmRolesSetupError/);
  assert.doesNotMatch(adminStore, /TODO\(backend\): GRANT SELECT ON public\.crm_user_salesman/);
  assert.doesNotMatch(admin, /CREATE TABLE/i);
  assert.doesNotMatch(admin, /ALTER TABLE/i);
  assert.doesNotMatch(adminStore, /CREATE TABLE/i);
  assert.doesNotMatch(adminStore, /ALTER TABLE/i);
  assert.doesNotMatch(admin, /crm_manager_reps/);
  assert.doesNotMatch(store, /replaceUserCrmSalesman/);
  assert.match(route, /requireMasterAdmin/);
  assert.match(page, /crm_user_salesman/);
  assert.doesNotMatch(adminStore + page, /commission_amt|crm_commission/i);
});
