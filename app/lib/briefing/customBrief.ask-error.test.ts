import assert from "node:assert/strict";
import { before, mock, test } from "node:test";

const SENTINEL = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';
const ID = "22222222-2222-4222-8222-222222222222";
const TENANT = "11111111-1111-1111-1111-111111111111";

const modeBox: { mode: "throw" | "asked" } = { mode: "throw" };

mock.module(new URL("../ask/run.ts", import.meta.url).href, {
  namedExports: {
    runAskQuestion: async function () {
      if (modeBox.mode === "asked") return { ok: false, error: SENTINEL };
      throw new Error(SENTINEL);
    },
  },
});

let runCustomBriefSections: typeof import("./customBrief").runCustomBriefSections;
let CUSTOM_BRIEF_ASK_PUBLIC: typeof import("./customBrief").CUSTOM_BRIEF_ASK_PUBLIC;

before(async function () {
  const mod = await import("./customBrief.ts");
  runCustomBriefSections = mod.runCustomBriefSections;
  CUSTOM_BRIEF_ASK_PUBLIC = mod.CUSTOM_BRIEF_ASK_PUBLIC;
});

test("runCustomBriefSections curates a thrown Ask-run SQL sentinel", async function () {
  modeBox.mode = "throw";
  const original = console.error;
  console.error = function () {};
  try {
    const sections = await runCustomBriefSections({
      request: new Request("http://local.test/"),
      companyTag: "yb",
      tenantId: TENANT,
      prompts: [{ id: ID, name: "Cash", prompt: "How is cash?", mode: "normal", missing: false }],
    });
    assert.equal(sections.length, 1);
    assert.equal(sections[0].error, CUSTOM_BRIEF_ASK_PUBLIC);
    assert.equal(JSON.stringify(sections).indexOf("zz_sentinel_c") < 0, true);
    assert.equal(JSON.stringify(sections).indexOf("SELECT") < 0, true);
  } finally {
    console.error = original;
  }
});

test("runCustomBriefSections curates asked.error SQL sentinel", async function () {
  modeBox.mode = "asked";
  const sections = await runCustomBriefSections({
    request: new Request("http://local.test/"),
    companyTag: "yb",
    tenantId: TENANT,
    prompts: [{ id: ID, name: "Cash", prompt: "How is cash?", mode: "normal", missing: false }],
  });
  assert.equal(sections[0].error, CUSTOM_BRIEF_ASK_PUBLIC);
  assert.equal(JSON.stringify(sections).indexOf("zz_sentinel_c") < 0, true);
});
