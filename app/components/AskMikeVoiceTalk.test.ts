import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  applyVoiceFinalTranscript,
  detectSendToMeCommand,
  shouldReplayVoiceRequest,
  stepVoiceRequest,
} from "../lib/askMikeVoice";
import {
  ASK_MIKE_SEND_NO_ANSWER_HINT,
  ASK_MIKE_SEND_NO_EMAIL_HINT,
  applySendToMeVoiceRequest,
} from "./AskMikeSendToMe";

const root = process.cwd();
const hookSrc = readFileSync(join(root, "app/components/AskMikeVoiceTalk.tsx"), "utf8");
const askMike = readFileSync(join(root, "app/components/AskMike.tsx"), "utf8");
const sendUi = readFileSync(join(root, "app/components/AskMikeSendToMe.tsx"), "utf8");
const voiceLib = readFileSync(join(root, "app/lib/askMikeVoice.ts"), "utf8");

test("voice button and idle hint stay visible on desktop", function () {
  assert.doesNotMatch(hookSrc, /sm:hidden/);
  assert.match(hookSrc, /line-clamp-2/);
  assert.match(hookSrc, /break-words/);
  assert.match(hookSrc, /hover:text-m-text/);
  assert.match(hookSrc, /text-m-text-muted/);
  assert.match(askMike, /<AskMikeVoiceStatus/);
  assert.match(askMike, /<AskMikeVoiceButton/);
});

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
  assert.match(askMike, /stepVoiceRequest\(state, "voice"\)/);
  assert.match(askMike, /openRequestId=\{sendToMeVoice\.requestId\}/);
  assert.match(sendUi, /openRequestId\s*=\s*0/);
  assert.match(sendUi, /lastHandledRequestIdRef/);
  assert.match(sendUi, /emailLoadedRef/);
  assert.match(sendUi, /applySendToMeVoiceRequest\(\{\s*hasAnswer: hasAnswerRef\.current,\s*hasEmail: hasEmailRef\.current,/);
  assert.match(sendUi, /if \(gate\.openDialog\)/);
  assert.match(sendUi, /setOpen\(true\)/);
  assert.match(sendUi, /data-testid="ask-mike-send-to-me-confirm"/);
  assert.match(sendUi, /data-testid="ask-mike-send-to-me-hint"/);
  const sendFn = sendUi.slice(sendUi.indexOf("async function send"), sendUi.indexOf("return ("));
  assert.match(sendFn, /\/api\/ask\/send-to-me/);
  assert.doesNotMatch(hookSrc, /\/api\/ask\/send-to-me/);
});

test("voice command does not open the dialog when there is no answer yet", function () {
  const gate = applySendToMeVoiceRequest({ hasAnswer: false, hasEmail: true });
  assert.equal(gate.openDialog, false);
  assert.equal(gate.hint, ASK_MIKE_SEND_NO_ANSWER_HINT);
  assert.equal(gate.hint, "Ask a question first");
  let input = "YTD GP%";
  input = applyVoiceFinalTranscript(input, "send this to me", function () {});
  assert.equal(input, "YTD GP%");
  assert.match(sendUi, /setVoiceGateHint\(gate\.hint\)/);
  assert.match(sendUi, /setOpen\(false\)/);
});

test("voice command does not open the dialog when hasEmail is false", function () {
  const gate = applySendToMeVoiceRequest({ hasAnswer: true, hasEmail: false });
  assert.equal(gate.openDialog, false);
  assert.equal(gate.hint, ASK_MIKE_SEND_NO_EMAIL_HINT);
  assert.equal(gate.hint, "Add your email in your profile / ask your admin");
  let input = "open AR";
  input = applyVoiceFinalTranscript(input, "email this to me", function () {});
  assert.equal(input, "open AR");
  const bothMissing = applySendToMeVoiceRequest({ hasAnswer: false, hasEmail: false });
  assert.equal(bothMissing.openDialog, false);
  assert.equal(bothMissing.hint, ASK_MIKE_SEND_NO_EMAIL_HINT);
  const ready = applySendToMeVoiceRequest({ hasAnswer: true, hasEmail: true });
  assert.equal(ready.openDialog, true);
  assert.equal(ready.hint, "");
});

test("voice confirm does not reopen after cancel or panel close", function () {
  assert.equal(shouldReplayVoiceRequest(3, 0, true), true);
  assert.equal(shouldReplayVoiceRequest(3, 3, true), false);
  assert.equal(shouldReplayVoiceRequest(0, 3, true), false);
  assert.equal(shouldReplayVoiceRequest(3, 0, false), false);
  assert.match(askMike, /stepVoiceRequest\(state, "close"\)/);
  assert.match(askMike, /stepVoiceRequest\(state, "cancel"\)/);
  assert.match(askMike, /voiceRequestPending=\{sendToMeVoice\.pending\}/);
  assert.match(askMike, /onVoiceRequestConsumed=/);
  assert.match(sendUi, /function consumeVoiceRequest/);
  assert.match(sendUi, /onVoiceRequestConsumed\?: \(\) => void/);
  assert.match(sendUi, /consumeVoiceRequest\(\)/);
  const cancelAt = sendUi.indexOf("Cancel");
  const cancelBlock = sendUi.slice(Math.max(0, cancelAt - 220), cancelAt);
  assert.match(cancelBlock, /consumeVoiceRequest\(\)/);
  assert.match(sendUi, /max-w-\[calc\(100vw-2rem\)\]/);
  assert.match(sendUi, /max-sm:left-4/);
  assert.match(sendUi, /max-sm:right-4/);
});

test("stepVoiceRequest is a single shared helper", function () {
  assert.match(voiceLib, /export function stepVoiceRequest/);
  assert.equal((voiceLib.match(/export function stepVoiceRequest/g) || []).length, 1);
  assert.doesNotMatch(askMike, /function stepVoiceRequest/);
  assert.doesNotMatch(hookSrc, /function stepVoiceRequest/);
  assert.doesNotMatch(sendUi, /function stepVoiceRequest/);
  assert.match(askMike, /import \{ stepVoiceRequest, type VoiceRequestState \} from "\.\.\/lib\/askMikeVoice"/);
});

test("Cancel then voice again opens the confirm", function () {
  const start = { requestId: 0, lastHandledId: 0, pending: false };
  const first = stepVoiceRequest(start, "voice");
  assert.equal(first.openConfirm, true);
  assert.equal(first.requestId, 1);
  const cancelled = stepVoiceRequest(first, "cancel");
  assert.equal(cancelled.openConfirm, false);
  assert.equal(cancelled.requestId, 1);
  assert.equal(cancelled.pending, false);
  const again = stepVoiceRequest(cancelled, "voice");
  assert.equal(again.requestId, 2);
  assert.equal(again.openConfirm, true);
});

test("Cancel, Close, reopen shows no confirm", function () {
  const first = stepVoiceRequest({ requestId: 0, lastHandledId: 0, pending: false }, "voice");
  const cancelled = stepVoiceRequest(first, "cancel");
  const closed = stepVoiceRequest(cancelled, "close");
  assert.equal(closed.requestId, 1);
  assert.equal(closed.pending, false);
  const reopened = stepVoiceRequest(closed, "remount");
  assert.equal(reopened.requestId, 1);
  assert.equal(reopened.pending, false);
  assert.equal(reopened.openConfirm, false);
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
