import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  applyVoiceFinalTranscript,
  detectSendToMeCommand,
  planVoiceSendToMe,
  shouldOpenSendToMeAfterAsk,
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
  assert.match(hookSrc, /onSendToMe\?: \(hit: \{ remainder: string; next: string \}\) => void/);
  assert.match(hookSrc, /onSendToMeRef\.current = onSendToMe/);
  assert.match(hookSrc, /applyVoiceFinalTranscript\(valueRef\.current, out\.finalText\)/);
  assert.match(hookSrc, /onSendToMeRef\.current\(\{ remainder: hit\.remainder, next: hit\.next \}\)/);
  assert.doesNotMatch(hookSrc, /appendDictation\(valueRef\.current, out\.finalText\)/);

  const hit = applyVoiceFinalTranscript("YTD GP%", "send this to me");
  assert.equal(hit.next, "YTD GP%");
  assert.equal(hit.isCommand, true);
  assert.equal(hit.remainder, "");
});

test("AskMike wires the voice command to the same Send to me confirm dialog", function () {
  assert.match(askMike, /onSendToMe:\s*function\s*\(hit\)\s*\{/);
  assert.match(askMike, /planVoiceSendToMe/);
  assert.match(askMike, /shouldOpenSendToMeAfterAsk/);
  assert.match(askMike, /void send\(plan\.question\)/);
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
  const hit = applyVoiceFinalTranscript("YTD GP%", "send this to me");
  assert.equal(hit.next, "YTD GP%");
  const alone = planVoiceSendToMe({ remainder: "", nextInput: "", hasAnswer: false });
  assert.equal(alone.action, "openConfirm");
  assert.match(sendUi, /setVoiceGateHint\(gate\.hint\)/);
  assert.match(sendUi, /setOpen\(false\)/);
});

test("voice command does not open the dialog when hasEmail is false", function () {
  const gate = applySendToMeVoiceRequest({ hasAnswer: true, hasEmail: false });
  assert.equal(gate.openDialog, false);
  assert.equal(gate.hint, ASK_MIKE_SEND_NO_EMAIL_HINT);
  assert.equal(gate.hint, "Add your email in your profile / ask your admin");
  const hit = applyVoiceFinalTranscript("open AR", "email this to me");
  assert.equal(hit.next, "open AR");
  assert.equal(hit.isCommand, true);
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
  assert.match(askMike, /planVoiceSendToMe/);
  assert.match(askMike, /shouldOpenSendToMeAfterAsk/);
  assert.match(askMike, /stepVoiceRequest/);
  assert.match(askMike, /type VoiceRequestState/);
  assert.match(askMike, /from "\.\.\/lib\/askMikeVoice"/);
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
  assert.match(hookSrc, /onSendToMe\?: \(hit: \{ remainder: string; next: string \}\) => void/);
  assert.doesNotMatch(hookSrc, /onSendToMe\?: \(.*email/);
  assert.doesNotMatch(askMike, /onSendToMe:\s*function\s*\([^)]*email/);
  assert.doesNotMatch(sendUi, /\bto:|\bemail:|\brecipients:|\bcc:|\bbcc:/);
  assert.match(sendUi, /JSON\.stringify\(\{\s*surface:\s*surface,\s*history:\s*history,/);

  const spoken = "email this to user@example.com";
  const next = applyVoiceFinalTranscript("", spoken);
  assert.equal(detectSendToMeCommand(spoken).isCommand, false);
  assert.equal(next.isCommand, false);
  assert.equal(next.next, spoken);
});

test("question plus send-to-me submits the question and opens confirm only after a successful answer", function () {
  assert.match(askMike, /sendToMeAfterAskRef/);
  assert.match(askMike, /void send\(plan\.question\)/);
  assert.match(askMike, /shouldOpenSendToMeAfterAsk\(\{\s*pending: sendToMeAfterAskRef\.current,\s*answerOk: answerOk,\s*cancelled: !openRef\.current,/);
  const askFn = askMike.slice(askMike.indexOf("async function send"), askMike.indexOf("function rerunSaved"));
  assert.match(askFn, /\/api\/ask/);
  assert.doesNotMatch(askFn, /\/api\/ask\/send-to-me/);
  assert.doesNotMatch(hookSrc, /\/api\/ask\/send-to-me/);
  assert.equal(
    shouldOpenSendToMeAfterAsk({ pending: true, answerOk: true }),
    true
  );
  assert.equal(shouldOpenSendToMeAfterAsk({ pending: true, answerOk: false }), false);
  assert.equal(shouldOpenSendToMeAfterAsk({ pending: true, answerOk: true, cancelled: true }), false);
  const plan = planVoiceSendToMe({
    remainder: "what's open AR over 90",
    nextInput: "what's open AR over 90",
    hasAnswer: false,
  });
  assert.equal(plan.action, "askThenConfirm");
  assert.equal(plan.question, "what's open AR over 90");
});

test("bob@x.com probe never opens confirm or calls send-to-me", function () {
  const spoken = "send it to bob@x.com";
  const hit = applyVoiceFinalTranscript("", spoken);
  assert.equal(hit.isCommand, false);
  assert.equal(detectSendToMeCommand(spoken).isCommand, false);
  assert.doesNotMatch(hookSrc, /\/api\/ask\/send-to-me/);
  const askFn = askMike.slice(askMike.indexOf("async function send"), askMike.indexOf("function rerunSaved"));
  assert.doesNotMatch(askFn, /\/api\/ask\/send-to-me/);
  assert.match(sendUi, /\/api\/ask\/send-to-me/);
});
