import assert from "node:assert/strict";
import test from "node:test";
import { resultClipHint, sessionRecognitionAlert } from "./session-chrome.js";

test("result clip hint only when latency is high and text is short", () => {
  assert.equal(
    resultClipHint({
      transcript: "短い",
      diagnostics: { audioStartLatencyMs: 50 },
      btEarbuds: false,
    }),
    "",
  );
  assert.match(
    resultClipHint({
      transcript: "短い",
      diagnostics: { audioStartLatencyMs: 900 },
      btEarbuds: false,
    }),
    /블루투스/,
  );
  assert.equal(
    resultClipHint({
      transcript: "これは十分に長い日本語の文です",
      diagnostics: { audioStartLatencyMs: 900 },
      btEarbuds: false,
    }),
    "",
  );
});

test("recording alerts stay free of clip hints", () => {
  const alert = sessionRecognitionAlert({
    phase: "recording",
    transcript: "はい",
    recognitionDiagnostics: { audioStartLatencyMs: 50 },
  });
  assert.equal(alert, null);
});