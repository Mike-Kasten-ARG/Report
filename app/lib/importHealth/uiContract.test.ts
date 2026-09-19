import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import {
  GL_RECON_POLICY_DISCLAIMER,
  IMPORT_HEALTH_API_PATH,
  IMPORT_HEALTH_UI_MOCK,
  isImportHealthUiPayload,
} from "./uiContract";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

test("UI contract documents GET /api/settings/freshness and a Demo-safe mock", function () {
  assert.equal(IMPORT_HEALTH_API_PATH, "/api/settings/freshness");
  assert.equal(isImportHealthUiPayload(IMPORT_HEALTH_UI_MOCK), true);
  assert.equal(IMPORT_HEALTH_UI_MOCK.mock, true);
  assert.equal(IMPORT_HEALTH_UI_MOCK.thresholds.lastSuccessHours, 24);
  assert.equal(IMPORT_HEALTH_UI_MOCK.thresholds.runningHours, 3);
  assert.equal(IMPORT_HEALTH_UI_MOCK.domains[0].status, "fresh");
  assert.equal(IMPORT_HEALTH_UI_MOCK.domains[1].status, "partial");
  assert.equal(IMPORT_HEALTH_UI_MOCK.products.bi.status, "fresh");
  assert.equal(IMPORT_HEALTH_UI_MOCK.products.bi.summary, "Healthy");
  assert.equal(IMPORT_HEALTH_UI_MOCK.products.crm.status, "not_licensed");
  assert.equal(IMPORT_HEALTH_UI_MOCK.products.crm.activated, false);
  assert.equal(IMPORT_HEALTH_UI_MOCK.recon.checks[1].samples[0].customer, "Alder Electric");
  assert.equal(IMPORT_HEALTH_UI_MOCK.recon.checks[1].samples[0].salesman, "Avery Walsh");
  assert.equal(IMPORT_HEALTH_UI_MOCK.dollarRecon.toleranceCents, 0);
  assert.equal(IMPORT_HEALTH_UI_MOCK.dollarRecon.rows[0].status, "reconciled");
  assert.equal(IMPORT_HEALTH_UI_MOCK.dollarRecon.rows[0].diffLabel, "—");
  assert.equal(IMPORT_HEALTH_UI_MOCK.dollarRecon.rows[2].status, "reconciled");
  assert.equal(IMPORT_HEALTH_UI_MOCK.dollarRecon.rows[3].id, "gl-debits-credits");
  assert.equal(IMPORT_HEALTH_UI_MOCK.dollarRecon.rows[3].status, "reconciled");
  assert.equal(IMPORT_HEALTH_UI_MOCK.dollarRecon.rows[3].diffLabel, "—");
  assert.doesNotMatch(JSON.stringify(IMPORT_HEALTH_UI_MOCK), /Hermes/i);
  assert.doesNotMatch(JSON.stringify(IMPORT_HEALTH_UI_MOCK), /commission/i);
});

test("Import health client calls the contract path and can fall back to the mock", function () {
  const client = readFileSync(join(root, "app/settings/freshness/DataFreshnessClient.tsx"), "utf8");
  assert.match(client, /IMPORT_HEALTH_API_PATH/);
  assert.match(client, /IMPORT_HEALTH_UI_MOCK/);
  assert.match(client, /sample import-health data/);
  assert.match(client, /import-health-product-bi/);
  assert.match(client, /import-health-product-crm/);
  assert.match(client, /import-health-dollar-recon/);
  assert.match(client, /Reconciliation status/);
  assert.match(client, /gl-recon-policy-disclaimer/);
  assert.match(client, /GL_RECON_POLICY_DISCLAIMER/);
  assert.match(client, /REVIEW REQUIRED/);
  assert.match(client, /INCOMPLETE/);
  assert.match(client, /FAILED/);
  assert.doesNotMatch(client, />Difference</);
  assert.doesNotMatch(client, /return "Diff"/);
  assert.doesNotMatch(client, />ERP</);
  assert.doesNotMatch(client, />Ask Mike</);
  assert.doesNotMatch(client, /row\.erpLabel/);
  assert.doesNotMatch(client, /row\.askMikeLabel/);
  assert.doesNotMatch(client, /row\.diffLabel/);
  assert.doesNotMatch(client, /importDollarRecon/);
  assert.equal(
    GL_RECON_POLICY_DISCLAIMER,
    "Reconciliation policy: Ask Mike considers totals reconciled when they agree with Inform within a 0.1% tolerance for rounding and source-calculation differences."
  );
  assert.doesNotMatch(client, /getSql/);
  assert.doesNotMatch(client, /ALTER TABLE/);
});

test("live freshness route maps the contract payload and does not ship mock: true", function () {
  const api = readFileSync(join(root, "app/api/settings/freshness/route.ts"), "utf8");
  const load = readFileSync(join(root, "app/lib/importHealthLoad.ts"), "utf8");
  assert.match(api, /toImportHealthUiPayload/);
  assert.match(api, /requireApiSessionTab\("settings"\)/);
  assert.doesNotMatch(api, /mock:\s*true/);
  assert.match(load, /toImportHealthUiPayload/);
  assert.match(load, /loadImportDollarRecon/);
  assert.doesNotMatch(load, /ALTER TABLE/);
});
