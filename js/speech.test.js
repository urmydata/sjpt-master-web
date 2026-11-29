import assert from "node:assert/strict";
import test from "node:test";
import { micDeniedHelp, micUnavailableHelp, pickJapaneseVoice, startCapture } from "./speech.js";

test("a denied microphone explains how to allow it in Chrome", () => {
  const help = micDeniedHelp();
  assert.match(help, /마이크/);
  assert.match(help, /Chrome/);
  assert.match(help, /허용/);
  assert.match(help, /새로고침/);
  assert.equal(micUnavailableHelp().includes("자물쇠"), false);
  assert.match(micUnavailableHelp(), /마이크가 연결/);
});

test("Japanese voice preference is Google 日本語, then Kyoko, then Ichiro", () => {
  const voices = [
    { name: "Ichiro", lang: "ja-JP" },
    { name: "Google US English", lang: "en-US" },
    { name: "Kyoko", lang: "ja-JP" },
    { name: "Google 日本語", lang: "ja-JP" },
  ];
  assert.equal(pickJapaneseVoice(voices).name, "Google 日本語");
  assert.equal(pickJapaneseVoice(voices.slice(0, 3)).name, "Kyoko");
  assert.equal(pickJapaneseVoice([voices[0], voices[1]]).name, "Ichiro");
  assert.equal(pickJapaneseVoice([voices[1]]), null);
});

test("capture is still a stub", () => {
  assert.throws(() => startCapture(), /startCapture/);
});
