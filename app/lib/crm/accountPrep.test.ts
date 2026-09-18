import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CRM_PREP_ACCOUNT_CHIP_LABEL,
  CRM_PREP_ACCOUNT_QUESTION,
  formatAccountTalkTrack,
} from "./accountTalkTrack";
import {
  activitiesToTalkInput,
  buildAccountPrepInput,
  crmAccountPrepMatchKeys,
  isCrmAccountPrepQuestion,
  mountAccountPrepTalkTrack,
  opportunitiesToTalkInput,
  variancePayloadToTalkInput,
} from "./accountPrep";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test("prep match keys prefer Inform cust_num text over uuid", function () {
  const keys = crmAccountPrepMatchKeys(
    {
      nteCustomerId: "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa",
      informCustomerId: "0000238",
      accountNumber: "0000238",
      name: "NET POWER ELECTRIC CORP",
    },
    "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa"
  );
  assert.equal(keys[0], "0000238");
  assert.ok(keys.indexOf("aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa") >= 0);
  assert.equal(keys.filter(function (row) { return row === "0000238"; }).length, 1);
});

test("variance + formatter surface YTD down and one driver for NET POWER smoke", function () {
  const variance = variancePayloadToTalkInput({
    customerTotal: { direction: "down", ytd: 1040000, lytd: 2130000, delta: -1090000, pct: -51.2 },
    period: { currentKind: "YTD" },
    products: [
      { label: "APELIO", sku: "APELIO", ytd: 0, lytd: 706000, delta: -706000, direction: "down" },
      { label: "CH", sku: "CH", ytd: 174000, lytd: 461000, delta: -287000, direction: "down" },
    ],
  });
  const input = buildAccountPrepInput({
    accountId: "0000238",
    account: { name: "NET POWER ELECTRIC CORP", informCustomerId: "0000238", nteCustomerId: "0000238" },
    variance: variance,
    openOpps: [{ name: "Panel upgrade", stage: "Quote", amount: 18000 }],
    lastActivities: [{ kind: "call", takeaway: "Asked about APELIO availability", at: "2026-09-17T12:00:00.000Z" }],
  });
  const track = mountAccountPrepTalkTrack(input);
  assert.deepEqual(track, formatAccountTalkTrack(input));
  assert.match(track.varianceFlash, /YTD/);
  assert.match(track.varianceFlash, /-51\.2%/);
  assert.match(track.varianceFlash, /down/i);
  assert.match(track.varianceFlash, /APELIO/);
  assert.ok(track.prose.indexOf("APELIO") >= 0);
  assert.doesNotMatch(track.prose, /commission/i);
});

test("open opps stay on Lead/Quote and prep question uses GTown exports", function () {
  const rows = opportunitiesToTalkInput(
    [
      { name: "Keep", stage: "Lead", amount: 10, nteCustomerId: "0000238" },
      { name: "Won skip", stage: "Won", amount: 99, nteCustomerId: "0000238" },
      { name: "Other book", stage: "Quote", amount: 5, nteCustomerId: "0009999" },
    ],
    ["0000238"]
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, "Keep");
  assert.equal(isCrmAccountPrepQuestion(CRM_PREP_ACCOUNT_QUESTION), true);
  assert.equal(CRM_PREP_ACCOUNT_CHIP_LABEL, "Prep this account");
  const src = read("app/lib/crm/accountPrep.ts") + read("app/components/CrmAskMikeDesk.tsx");
  assert.match(src, /CRM_PREP_ACCOUNT_CHIP_LABEL/);
  assert.match(src, /formatAccountTalkTrack/);
  assert.doesNotMatch(src, /commission|NTE_\*|ALTER TABLE/i);
});

test("prep notes map CRM activity body and list path expands Inform aliases", function () {
  const notes = activitiesToTalkInput([
    { type: "call", body: "Asked about APELIO availability", createdAt: "2026-09-17T12:00:00.000Z" },
  ]);
  assert.equal(notes.length, 1);
  assert.equal(notes[0].kind, "call");
  assert.equal(notes[0].takeaway, "Asked about APELIO availability");
  const track = mountAccountPrepTalkTrack(
    buildAccountPrepInput({
      accountId: "0000238",
      account: { name: "NET POWER ELECTRIC CORP", informCustomerId: "0000238" },
      lastActivities: notes,
    })
  );
  assert.match(track.lastNote, /Asked about APELIO/);
  const mvp = read("app/lib/crm/activitiesMvp.ts");
  assert.match(mvp, /withExpandedAccountKeys/);
  assert.match(mvp, /accountCustNums/);
  assert.match(mvp, /informCustomerId/);
  assert.match(mvp, /TRIM\(/);
  const client = read("app/lib/crm/accountPrepClient.ts");
  assert.match(client, /nteCustomerId/);
  assert.match(client, /crmAccountVarianceApiHref/);
});
