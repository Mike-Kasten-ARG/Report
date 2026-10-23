import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  applyVoiceFinalTranscript,
  detectSendToMeCommand,
} from "../lib/askMikeVoice";

const root = process.cwd();
const hookSrc = readFileSync(join(root, "app/components/AskMikeVoiceTalk.tsx"), "utf8");
const askMike = readFileSync(join(root, "app/components/AskMike.tsx"), "utf8");
const sendUi = readFileSync(join(root, "app/components/AskMikeSendToMe.tsx"), "utf8");

test("useAskMikeVoiceTalk treats a final command as open-dialog, not dictation", function () {
  assert.match(hookSrc, /onSendToMe\?: \(\) => void/);
  assert.match(hookSrc, /onSendToMeRef\.current = onSendToMe/);
  assert.match(
    hookSrc,
    /applyVoiceFinalTranscript\(valueRef\.current, out\.finalText, onSendToMeRef\.current\)/
  );
  assert.doesNotMatch(hookSrc, /appendDictation\(valueRef\.current, out\.finalText\)/);

  let opened = 0;
  let input = "YTD GP%";
  input = applyVoiceFinalTranscript(input, "send this to me", function () {
    opened += 1;
  });
  assert.equal(input, "YTD GP%");
  assert.equal(opened, 1);
});

test("AskMike wires the voice command to the same Send to me confirm dialog", function () {
  assert.match(askMike, /onSendToMe:\s*function\s*\(\)\s*\{/);
  assert.match(askMike, /setSendToMeOpenId/);
  assert.match(askMike, /openRequestId=\{sendToMeOpenId\}/);
  assert.match(sendUi, /openRequestId\s*=\s*0/);
  assert.match(sendUi, /if \(!openRequestId\) return;/);
  assert.match(sendUi, /setOpen\(true\)/);
  assert.match(sendUi, /data-testid="ask-mike-send-to-me-confirm"/);
  const sendFn = sendUi.slice(sendUi.indexOf("async function send"), sendUi.indexOf("return ("));
  assert.match(sendFn, /\/api\/ask\/send-to-me/);
  assert.doesNotMatch(hookSrc, /\/api\/ask\/send-to-me/);
});

test("speech never supplies a recipient address to Send to me", function () {
  assert.match(hookSrc, /onSendToMe\?: \(\) => void/);
  assert.doesNotMatch(hookSrc, /onSendToMe\?: \(.*email/);
  assert.doesNotMatch(askMike, /onSendToMe:\s*function\s*\([^)]+/);
  assert.doesNotMatch(sendUi, /\bto:|\bemail:|\brecipients:|\bcc:|\bbcc:/);
  assert.match(sendUi, /JSON\.stringify\(\{\s*surface:\s*surface,\s*history:\s*history,/);

  const spoken = "email this to user@example.com";
  let opened = 0;
  const next = applyVoiceFinalTranscript("", spoken, function (to?: string) {
    opened += 1;
    assert.equal(to, undefined);
  });
  assert.equal(detectSendToMeCommand(spoken).isCommand, false);
  assert.equal(next, spoken);
  assert.equal(opened, 0);
});
