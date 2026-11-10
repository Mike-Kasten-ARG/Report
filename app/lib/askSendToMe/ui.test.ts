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

test("Send to me stays disabled until there is an answer and hasEmail", function () {
  assert.match(sendUi, /conversationHasAnswer\(hasAnswer\) && hasEmail/);
  assert.match(sendUi, /disabled=\{!ready \|\| sending\}/);
  assert.match(sendUi, /Add your email in your/);
  assert.match(sendUi, /PROFILE_HREF/);
  assert.match(sendUi, /\/ ask your admin/);
  assert.match(sendUi, /href=\{PROFILE_HREF\}/);
  assert.match(sendUi, /Email this conversation to/);
  assert.match(sendUi, /Sent to your email/);
  assert.match(sendUi, /res\.status === 409/);
  assert.match(sendUi, /res\.status === 429/);
  assert.match(sendUi, /res\.status === 403/);
  assert.match(sendUi, /data-testid="ask-mike-send-to-me"/);
  assert.doesNotMatch(sendUi, /\bto:|\bemail:|\brecipients:|\bcc:|\bbcc:/);
  assert.doesNotMatch(sendUi, /SOC 2/);
});
