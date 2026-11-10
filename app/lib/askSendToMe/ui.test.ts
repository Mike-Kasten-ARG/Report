import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const sendUi = readFileSync("app/components/AskMikeSendToMe.tsx", "utf8");
const askMike = readFileSync("app/components/AskMike.tsx", "utf8");

test("AskMike mounts AskMikeSendToMe once in the header and passes surface", function () {
  assert.match(askMike, /import AskMikeSendToMe from "\.\/AskMikeSendToMe"/);
  assert.match(askMike, /<AskMikeSendToMe/);
  assert.match(askMike, /surface=\{sendSurface\}/);
  assert.match(askMike, /hasAnswer=\{hasSendAnswer\}/);
  const mounts = askMike.split("<AskMikeSendToMe").length - 1;
  assert.equal(mounts, 1);
  assert.match(askMike, /sendSurface = collectionsSurface \? "collections" : crmSurface \? "crm" : "bi"/);
  const header = askMike.slice(askMike.indexOf("<header"), askMike.indexOf("</header>"));
  assert.match(header, /AskMikeSendToMe/);
});

test("no-tenant Master confirm dialog warns before a partial send with the real dropped count", function () {
  assert.match(askMike, /isMaster=\{!!\(sessionUser && sessionUser\.isMaster\)\}/);
  assert.match(sendUi, /noTenantMasterAskSendPreview\(history\)/);
  assert.match(sendUi, /noTenantMasterDroppedTurnsNote/);
  assert.match(sendUi, /data-testid="ask-mike-send-to-me-dropped"/);
  assert.match(sendUi, /preview\.droppedNote/);
  assert.match(sendUi, /preview\.allDroppedHint/);
  assert.match(sendUi, /ASK_SEND_SELECT_TENANT_HINT|allDroppedHint/);
  const dialog = sendUi.slice(sendUi.indexOf("ask-mike-send-to-me-confirm"), sendUi.indexOf("{sending ? \"Sending"));
  assert.match(dialog, /ask-mike-send-to-me-dropped/);
  assert.match(dialog, /ask-mike-send-to-me-error/);
});

test("no-tenant Master confirm Send is disabled when every turn would be dropped", function () {
  assert.match(sendUi, /const allDropped = !!preview\.allDroppedHint/);
  assert.match(sendUi, /if \(!ready \|\| sending \|\| allDropped\) return/);
  const dialog = sendUi.slice(sendUi.indexOf("ask-mike-send-to-me-confirm"), sendUi.indexOf("{sending ? \"Sending"));
  assert.match(dialog, /disabled=\{sending \|\| allDropped\}/);
  assert.match(dialog, /error \|\| preview\.allDroppedHint/);
});

test("Send to me stays disabled until there is an answer and hasEmail", function () {
  assert.match(sendUi, /conversationHasAnswer\(hasAnswer\) && hasEmail/);
  assert.match(sendUi, /disabled=\{!ready \|\| sending\}/);
  assert.match(sendUi, /Add your email in your profile \/ ask your admin/);
  assert.match(sendUi, /Email this conversation to/);
  assert.match(sendUi, /Sent to your email/);
  assert.match(sendUi, /res\.status === 409/);
  assert.match(sendUi, /res\.status === 429/);
  assert.match(sendUi, /res\.status === 403/);
  assert.match(sendUi, /data-testid="ask-mike-send-to-me"/);
  assert.doesNotMatch(sendUi, /\bto:|\bemail:|\brecipients:|\bcc:|\bbcc:/);
  assert.doesNotMatch(sendUi, /SOC 2/);
});
