import test from "node:test";
import assert from "node:assert/strict";
import {
  appendDictation,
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
  assert.match(voiceTalkCopy("listening").hint, /Listening/);
  assert.match(voiceTalkCopy("unsupported").hint, /not available/i);
  assert.match(voiceTalkCopy("denied").hint, /blocked/i);
});
