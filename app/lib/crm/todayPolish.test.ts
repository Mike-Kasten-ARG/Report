import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

test("Today WD polish stays on Coder 5 slots and persist helpers", function () {
  const logSlot = readFileSync(join(here, "../../components/crm/CrmTodayLogSlot.tsx"), "utf8");
  const stageSlot = readFileSync(join(here, "../../components/crm/CrmTodayStageSlot.tsx"), "utf8");
  const list = readFileSync(join(here, "../../crm/today/CrmFieldClient.tsx"), "utf8");
  const page = readFileSync(join(here, "../../crm/today/page.tsx"), "utf8");
  const src = logSlot + stageSlot + list + page;

  assert.match(logSlot, /data-crm-slot="today-quick-log"/);
  assert.match(logSlot, /logFieldActivity/);
  assert.match(logSlot, /CRM_FIELD_ACTIVITY_TYPES/);
  assert.match(logSlot, /followUpAt/);
  assert.doesNotMatch(logSlot, /meeting/);
  assert.doesNotMatch(logSlot, /\/api\/crm\/activity/);

  assert.match(stageSlot, /data-crm-slot="today-stage"/);
  assert.match(stageSlot, /patchOpportunityNextAction/);
  assert.match(stageSlot, /nextActionAt/);
  assert.match(stageSlot, /todayStageChipValue/);
  assert.match(stageSlot, /fetchCrmOpportunity/);
  assert.doesNotMatch(stageSlot, /crmOpportunityHref/);

  assert.match(list, /data-crm-slot="today-quick-log-fab"/);
  assert.match(list, /data-crm-log-open=\{openLog \? "1" : ""\}/);
  assert.match(list, /variant="fab"/);
  assert.match(list, /autoOpen=\{openLog\}/);
  assert.match(list, /fetchFieldFollowUps/);
  assert.match(list, /CRM_TODAY_CACHE_KIND/);
  assert.match(list, /readListCache/);
  assert.match(list, /CrmTrust/);
  assert.match(list, /Reading the books/);
  assert.match(list, /CrmTodaySalespersonCard/);
  assert.match(list, /followUpWithSalespersonLabels/);
  assert.match(page, /searchParams\.log/);
  assert.match(page, /searchParams\.account/);
  assert.match(page, /searchParams\.opp/);

  assert.equal(existsSync(join(here, "../../components/crm/CrmFieldLogSheet.tsx")), false);
  assert.equal(existsSync(join(here, "../../components/crm/CrmFieldStagePad.tsx")), false);
  assert.equal(existsSync(join(here, "../../components/crm/CrmFieldVoiceButton.tsx")), false);
  assert.doesNotMatch(src, /commission/i);
  assert.doesNotMatch(src, /Collections/);
  assert.doesNotMatch(src, /ADD COLUMN/);
  assert.doesNotMatch(src, /Hermes/i);
  assert.doesNotMatch(src, /CREATE TABLE/);
});
