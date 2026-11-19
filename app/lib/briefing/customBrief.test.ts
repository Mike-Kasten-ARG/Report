import test from "node:test";
import assert from "node:assert/strict";
import {
  CUSTOM_BRIEF_ASK_PUBLIC,
  CUSTOM_BRIEF_EMAIL_PUBLIC,
  CUSTOM_BRIEF_PATH,
  CUSTOM_BRIEF_PROMPT_MAX,
  CUSTOM_BRIEF_TIMEZONE,
  customBriefEmailFailureSection,
  addCustomBriefPromptId,
  customBriefAsOf,
  customBriefAvailableRows,
  customBriefDbSetupError,
  customBriefEmptyReason,
  customBriefNeedsColumns,
  customBriefSectionsToEmail,
  customBriefSelectedRows,
  defaultCustomBriefConfig,
  moveCustomBriefPromptId,
  normalizeCustomBriefPromptIds,
  normalizeCustomBriefUserId,
  pickCustomBriefFromRow,
  removeCustomBriefPromptId,
  publicCustomBriefAskError,
  sectionFromAskError,
  sectionFromMissingPrompt,
} from "./customBriefShared";
import { GL_ROLE_DENIED } from "../glAccess";
import { PICK_ONE_COMPANY, PICK_ONE_TENANT } from "../tenantScopeConstants";

const ID_A = "11111111-1111-4111-8111-111111111111";
const ID_B = "22222222-2222-4222-8222-222222222222";
const ID_C = "33333333-3333-4333-8333-333333333333";
const ID_D = "44444444-4444-4444-8444-444444444444";
const ID_E = "55555555-5555-4555-8555-555555555555";
const ID_F = "66666666-6666-4666-8666-666666666666";

test("normalizeCustomBriefPromptIds keeps unique uuids in order and caps the list", function () {
  assert.deepEqual(normalizeCustomBriefPromptIds(null), []);
  assert.deepEqual(normalizeCustomBriefPromptIds("not-json"), []);
  assert.deepEqual(normalizeCustomBriefPromptIds([ID_A, "nope", ID_A, ID_B]), [ID_A, ID_B]);
  const capped = normalizeCustomBriefPromptIds([ID_A, ID_B, ID_C, ID_D, ID_E, ID_F]);
  assert.deepEqual(capped, [ID_A, ID_B, ID_C, ID_D, ID_E]);
  assert.equal(capped.length, CUSTOM_BRIEF_PROMPT_MAX);
});

test("pickCustomBriefFromRow defaults when columns are absent", function () {
  assert.deepEqual(pickCustomBriefFromRow(null), defaultCustomBriefConfig());
  assert.deepEqual(pickCustomBriefFromRow({ enabled: true, recipients: [] }), defaultCustomBriefConfig());
  const picked = pickCustomBriefFromRow({
    custom_brief_enabled: "t",
    custom_brief_prompt_ids: JSON.stringify([ID_A, ID_B]),
    custom_brief_user_id: "user-1",
  });
  assert.equal(picked.customBriefEnabled, true);
  assert.deepEqual(picked.customBriefPromptIds, [ID_A, ID_B]);
  assert.equal(picked.customBriefUserId, "user-1");
});

test("customBriefNeedsColumns is true only when configuring Custom Brief", function () {
  assert.equal(customBriefNeedsColumns(defaultCustomBriefConfig()), false);
  assert.equal(customBriefNeedsColumns({ customBriefEnabled: false, customBriefPromptIds: [] }), false);
  assert.equal(customBriefNeedsColumns({ customBriefEnabled: true }), true);
  assert.equal(customBriefNeedsColumns({ customBriefPromptIds: [ID_A] }), true);
});

test("normalizeCustomBriefUserId trims empty to null", function () {
  assert.equal(normalizeCustomBriefUserId(""), null);
  assert.equal(normalizeCustomBriefUserId("  "), null);
  assert.equal(normalizeCustomBriefUserId("abc"), "abc");
});

test("as-of stamp uses America/New_York", function () {
  assert.equal(CUSTOM_BRIEF_TIMEZONE, "America/New_York");
  const stamp = customBriefAsOf(new Date("2026-03-12T08:00:00.000Z"));
  assert.match(stamp, /2026/);
  assert.match(stamp, /Mar/);
});

test("missing prompts and Ask Mike errors fail soft as isolated sections", function () {
  const missing = sectionFromMissingPrompt({
    id: ID_A,
    name: "AR aging",
    prompt: "",
    mode: "normal",
    missing: true,
  });
  assert.equal(missing.answer, null);
  assert.match(missing.error || "", /no longer available/);
  const failed = sectionFromAskError(
    { id: ID_B, name: "Cash", prompt: "How is cash?", mode: "Predict", missing: false },
    "Ask Mike has no OpenAI credentials."
  );
  assert.equal(failed.predict, true);
  assert.equal(failed.answer, null);
  assert.match(failed.error || "", /OpenAI/);
  const email = customBriefSectionsToEmail([missing, failed]);
  assert.equal(email.length, 2);
  assert.equal(email[0].href, CUSTOM_BRIEF_PATH);
  assert.match(email[0].title, /Custom Brief/);
  assert.match(email[1].summary, /Could not load this prompt/);
});

test("Custom Brief keeps curated Ask copy for CRM unavailable, pick-one, and GL role denied", function () {
  assert.equal(publicCustomBriefAskError("CRM is not available for this login."), "CRM is not available for this login.");
  assert.equal(publicCustomBriefAskError(PICK_ONE_TENANT), PICK_ONE_TENANT);
  assert.equal(publicCustomBriefAskError(PICK_ONE_COMPANY), PICK_ONE_COMPANY);
  assert.equal(publicCustomBriefAskError(GL_ROLE_DENIED), GL_ROLE_DENIED);
  assert.equal(
    publicCustomBriefAskError('relation "zz_sentinel_c" does not exist SELECT customerId amount required'),
    CUSTOM_BRIEF_ASK_PUBLIC
  );
});

test("Custom Brief Ask-run and email summaries never include SQL sentinel text", function () {
  const sentinel = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';
  const original = console.error;
  console.error = function () {};
  try {
    const failed = sectionFromAskError(
      { id: ID_B, name: "Cash", prompt: "How is cash?", mode: "normal", missing: false },
      sentinel
    );
    assert.equal(failed.error, CUSTOM_BRIEF_ASK_PUBLIC);
    assert.equal(String(failed.error).indexOf("zz_sentinel_c") < 0, true);
    const emailed = customBriefSectionsToEmail([failed]);
    assert.match(emailed[0].summary, /Could not load this prompt/);
    assert.equal(emailed[0].summary.indexOf("zz_sentinel_c") < 0, true);
    assert.equal(emailed[0].summary.indexOf("SELECT") < 0, true);
    const morning = customBriefEmailFailureSection(new Error(sentinel));
    assert.equal(morning.summary, CUSTOM_BRIEF_EMAIL_PUBLIC);
    assert.equal(morning.summary.indexOf(sentinel) < 0, true);
    assert.equal(JSON.stringify(morning).indexOf("zz_sentinel_c") < 0, true);
  } finally {
    console.error = original;
  }
});

test("empty reason is no_prompts only when Custom Brief is on with zero picks", function () {
  assert.equal(customBriefEmptyReason(false, [ID_A]), "disabled");
  assert.equal(customBriefEmptyReason(true, []), "no_prompts");
  assert.equal(customBriefEmptyReason(true, [ID_A]), null);
});

test("add/remove/move Custom Brief picks stay unique, ordered, and capped at 5", function () {
  assert.deepEqual(addCustomBriefPromptId([], ID_A), [ID_A]);
  assert.deepEqual(addCustomBriefPromptId([ID_A], ID_A), [ID_A]);
  assert.deepEqual(addCustomBriefPromptId([ID_A], "nope"), [ID_A]);
  const five = addCustomBriefPromptId([ID_A, ID_B, ID_C, ID_D, ID_E], ID_F);
  assert.deepEqual(five, [ID_A, ID_B, ID_C, ID_D, ID_E]);
  assert.equal(five.length, CUSTOM_BRIEF_PROMPT_MAX);
  assert.deepEqual(removeCustomBriefPromptId([ID_A, ID_B], ID_A), [ID_B]);
  assert.deepEqual(moveCustomBriefPromptId([ID_A, ID_B, ID_C], ID_A, 1), [ID_B, ID_A, ID_C]);
  assert.deepEqual(moveCustomBriefPromptId([ID_A, ID_B, ID_C], ID_A, -1), [ID_A, ID_B, ID_C]);
  assert.deepEqual(moveCustomBriefPromptId([ID_A, ID_B, ID_C], ID_C, 1), [ID_A, ID_B, ID_C]);
});

test("selected picker rows keep saved order and flag missing prompts", function () {
  const selected = customBriefSelectedRows(
    [ID_A, ID_B, ID_C],
    [{ id: ID_A, name: "Cash", prompt: "How is cash?", mode: "normal" }],
    [{ id: ID_B, name: "Gone", prompt: "", mode: "normal", missing: true }]
  );
  assert.equal(selected.length, 3);
  assert.equal(selected[0].name, "Cash");
  assert.equal(selected[0].missing, false);
  assert.equal(selected[1].missing, true);
  assert.equal(selected[2].missing, true);
  const available = customBriefAvailableRows([ID_A], [
    { id: ID_A, name: "Cash", prompt: "How is cash?" },
    { id: ID_B, name: "AR", prompt: "Aging?" },
  ]);
  assert.equal(available.length, 1);
  assert.equal(available[0].id, ID_B);
});

test("setup error names Custom Brief SQL pack and stays TODO(backend)", function () {
  const msg = customBriefDbSetupError(new Error("column does not exist"));
  assert.match(msg, /^TODO\(backend\):/);
  assert.match(msg, /custom-brief\.sql/);
  assert.equal(msg.indexOf("Hermes"), -1);
});
