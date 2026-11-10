import test from "node:test";
import assert from "node:assert/strict";
import {
  appendDictation,
  applyVoiceFinalTranscript,
  detectSendToMeCommand,
  isPermissionDeniedError,
  speechRecognitionCtor,
  transcriptFromResults,
  voiceTalkCopy,
} from "./askMikeVoice";

test("speechRecognitionCtor prefers standard then webkit", function () {
  function Standard() {}
  function Webkit() {}
  assert.equal(speechRecognitionCtor(null), null);
  assert.equal(speechRecognitionCtor({}), null);
  assert.equal(speechRecognitionCtor({ SpeechRecognition: Standard as never }), Standard);
  assert.equal(speechRecognitionCtor({ webkitSpeechRecognition: Webkit as never }), Webkit);
  assert.equal(
    speechRecognitionCtor({
      SpeechRecognition: Standard as never,
      webkitSpeechRecognition: Webkit as never,
    }),
    Standard
  );
});

test("appendDictation joins spoken text into the prompt", function () {
  assert.equal(appendDictation("", "who's past due"), "who's past due");
  assert.equal(appendDictation("YTD GP%  ", "top returns"), "YTD GP% top returns");
  assert.equal(appendDictation("open pipeline", "  "), "open pipeline");
  assert.equal(appendDictation("", "   "), "");
});

test("transcriptFromResults splits final vs interim from resultIndex", function () {
  const results = [
    { isFinal: true, 0: { transcript: "old " } },
    { isFinal: true, 0: { transcript: "who is " } },
    { isFinal: false, 0: { transcript: "past due" } },
  ];
  const fromOne = transcriptFromResults(results, 1);
  assert.equal(fromOne.finalText, "who is ");
  assert.equal(fromOne.interimText, "past due");
  const fromZero = transcriptFromResults(results, 0);
  assert.equal(fromZero.finalText, "old who is ");
  assert.equal(fromZero.interimText, "past due");
});

test("permission and copy cover idle listening unsupported denied", function () {
  assert.equal(isPermissionDeniedError("not-allowed"), true);
  assert.equal(isPermissionDeniedError("service-not-allowed"), true);
  assert.equal(isPermissionDeniedError("no-speech"), false);
  assert.equal(isPermissionDeniedError("aborted"), false);
  assert.match(voiceTalkCopy("idle").aria, /dictate/i);
  assert.equal(
    voiceTalkCopy("idle").hint,
    "Tap to dictate. Say 'send this to me' to email this chat to yourself."
  );
  assert.match(voiceTalkCopy("listening").hint, /Listening/);
  assert.match(voiceTalkCopy("unsupported").hint, /not available/i);
  assert.match(voiceTalkCopy("denied").hint, /blocked/i);
});

const COMMAND_CASES: Array<{ text: string; remainder: string }> = [
  { text: "send this to me", remainder: "" },
  { text: "email this to me", remainder: "" },
  { text: "send me this", remainder: "" },
  { text: "send it to me", remainder: "" },
  { text: "email me this", remainder: "" },
  { text: "Send this to me!", remainder: "" },
  { text: "EMAIL THIS TO ME", remainder: "" },
  { text: "send this to me please", remainder: "" },
  { text: "email me this, please.", remainder: "" },
  { text: "overdue AR send this to me", remainder: "overdue AR" },
  { text: "please, send it to me.", remainder: "please" },
  { text: "  send this to me  ", remainder: "" },
];

const TRAILING_COMMAND_AFTER_QUESTION: Array<{ text: string; remainder: string }> = [
  { text: "what's my overdue AR send this to me", remainder: "what's my overdue AR" },
  { text: "which customers are late, email this to me", remainder: "which customers are late" },
  { text: "what is my open AR send it to me", remainder: "what is my open AR" },
  { text: "who is past due email me this", remainder: "who is past due" },
  { text: "when is the next close send this to me please", remainder: "when is the next close" },
  { text: "where's my overdue AR send this to me", remainder: "where's my overdue AR" },
  { text: "how much overdue AR do I have, send this to me", remainder: "how much overdue AR do I have" },
];

const NOT_COMMAND_CASES = [
  "send this to bob@x.com",
  "send this to bob",
  "what did we send to Meijer",
  "send this to me later",
  "send me the Meijer numbers",
  "email this report",
  "",
  "can you send this to them",
];

const QUESTION_ABOUT_SENDING = [
  "can you send this to me?",
  "how do I send this to me",
  "why didn't it send this to me",
  "why didn't you send this to me?",
  "can you send me this",
  "send this to me?",
  "what's my overdue AR send this to me?",
  "could you send it to me",
  "would you send this to me",
  "will you send me this",
  "did you send this to me",
  "do send this to me",
  "what should we send this to me",
  "how do I send this to me please",
  "who should send this to me",
  "when can you send this to me",
  "where did we send this to me",
  "which one should send this to me",
  "send this to bob",
];

test("detectSendToMeCommand matches whole phrases at the end of an utterance", function () {
  assert.ok(COMMAND_CASES.length + NOT_COMMAND_CASES.length >= 12);
  for (let i = 0; i < COMMAND_CASES.length; i++) {
    const row = COMMAND_CASES[i];
    const out = detectSendToMeCommand(row.text);
    assert.equal(out.isCommand, true, row.text);
    assert.equal(out.remainder, row.remainder, row.text);
  }
});

test("detectSendToMeCommand treats a trailing send-to-me phrase after a real question as a command", function () {
  assert.ok(TRAILING_COMMAND_AFTER_QUESTION.length >= 2);
  for (let i = 0; i < TRAILING_COMMAND_AFTER_QUESTION.length; i++) {
    const row = TRAILING_COMMAND_AFTER_QUESTION[i];
    const out = detectSendToMeCommand(row.text);
    assert.equal(out.isCommand, true, row.text);
    assert.equal(out.remainder, row.remainder, row.text);
  }
});

test("detectSendToMeCommand rejects addresses, other people, and questions", function () {
  for (let i = 0; i < NOT_COMMAND_CASES.length; i++) {
    const text = NOT_COMMAND_CASES[i];
    const out = detectSendToMeCommand(text);
    assert.equal(out.isCommand, false, text);
    if (text) assert.equal(out.remainder, text, text);
  }
});

test("detectSendToMeCommand rejects question-word and question-mark utterances", function () {
  const questions = ["why didn't you send this to me?", "can you send me this"];
  for (let i = 0; i < questions.length; i++) {
    const text = questions[i];
    const out = detectSendToMeCommand(text);
    assert.equal(out.isCommand, false, text);
    assert.equal(out.remainder, text, text);
  }
  assert.equal(detectSendToMeCommand("send this to me?").isCommand, false);
  assert.equal(detectSendToMeCommand("could you send it to me").isCommand, false);
  assert.equal(detectSendToMeCommand("would you send this to me").isCommand, false);
  assert.equal(detectSendToMeCommand("will you send me this").isCommand, false);
  assert.equal(detectSendToMeCommand("did you send this to me").isCommand, false);
  assert.equal(detectSendToMeCommand("do send this to me").isCommand, false);
  assert.equal(detectSendToMeCommand("what should we send this to me").isCommand, false);
  assert.equal(detectSendToMeCommand("how do I send this to me").isCommand, false);
  assert.equal(detectSendToMeCommand("who should send this to me").isCommand, false);
  assert.equal(detectSendToMeCommand("when can you send this to me").isCommand, false);
  assert.equal(detectSendToMeCommand("where did we send this to me").isCommand, false);
  assert.equal(detectSendToMeCommand("which one should send this to me").isCommand, false);
});

test("detectSendToMeCommand keeps questions about sending as non-commands", function () {
  assert.ok(QUESTION_ABOUT_SENDING.length >= 5);
  for (let i = 0; i < QUESTION_ABOUT_SENDING.length; i++) {
    const text = QUESTION_ABOUT_SENDING[i];
    const out = detectSendToMeCommand(text);
    assert.equal(out.isCommand, false, text);
    if (text) assert.equal(out.remainder, text, text);
  }
});

test("detectSendToMeCommand strips a slash-separated trailing command", function () {
  const out = detectSendToMeCommand("AR/send this to me");
  assert.equal(out.isCommand, true);
  assert.equal(out.remainder, "AR");
  assert.equal(applyVoiceFinalTranscript("", "AR/send this to me"), "AR");
});

test("applyVoiceFinalTranscript opens send-to-me and does not append the command", function () {
  let calls = 0;
  function onSendToMe() {
    calls += 1;
    assert.equal(arguments.length, 0);
  }
  assert.equal(applyVoiceFinalTranscript("", "send this to me", onSendToMe), "");
  assert.equal(applyVoiceFinalTranscript("YTD GP%", "send this to me", onSendToMe), "YTD GP%");
  assert.equal(
    applyVoiceFinalTranscript("", "overdue AR send this to me", onSendToMe),
    "overdue AR"
  );
  assert.equal(applyVoiceFinalTranscript("send this to", "me", onSendToMe), "");
  assert.equal(
    applyVoiceFinalTranscript("", "what's my overdue AR send this to me", onSendToMe),
    "what's my overdue AR"
  );
  assert.equal(
    applyVoiceFinalTranscript("", "which customers are late, email this to me", onSendToMe),
    "which customers are late"
  );
  assert.equal(calls, 6);
});

test("applyVoiceFinalTranscript leaves questions about sending in the composer", function () {
  let calls = 0;
  function onSendToMe() {
    calls += 1;
  }
  assert.equal(
    applyVoiceFinalTranscript("", "can you send this to me?", onSendToMe),
    "can you send this to me?"
  );
  assert.equal(
    applyVoiceFinalTranscript("", "how do I send this to me", onSendToMe),
    "how do I send this to me"
  );
  assert.equal(
    applyVoiceFinalTranscript("open AR", "why didn't it send this to me", onSendToMe),
    "open AR why didn't it send this to me"
  );
  assert.equal(calls, 0);
});

test("an address in speech is not a command and never becomes a recipient", function () {
  let calls = 0;
  function onSendToMe(to?: string) {
    calls += 1;
    assert.equal(to, undefined);
  }
  const spoken = "send this to bob@x.com";
  const next = applyVoiceFinalTranscript("open AR", spoken, onSendToMe);
  assert.equal(next, "open AR send this to bob@x.com");
  assert.equal(calls, 0);
  assert.equal(detectSendToMeCommand(spoken).isCommand, false);
  assert.equal(applyVoiceFinalTranscript.length, 3);
});
