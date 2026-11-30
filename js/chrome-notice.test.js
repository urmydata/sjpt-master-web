import assert from "node:assert/strict";
import test from "node:test";
import {
  chromeIntentUrl,
  chromeNoticeModel,
  describeChromeNoticeBrowser,
  hasSpeechRecognitionInEnv,
} from "./chrome-notice.js";

const CHROME_ANDROID =
  "Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const SAMSUNG =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/31.0 Chrome/148.0.0.0 Mobile Safari/537.36";
const KAKAO =
  "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 KAKAOTALK/10.9.2 Chrome/131.0.0.0 Mobile Safari/537.36";
const DESKTOP_CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const SAFARI_IOS =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

function FakeRec() {}
function chromeEnv(ua, extra = {}) {
  return {
    userAgent: ua,
    pageUrl: "https://example.github.io/sjpt-master-web/#/",
    SpeechRecognition: FakeRec,
    webkitSpeechRecognition: FakeRec,
    ...extra,
  };
}

test("chrome notice variant by user agent", () => {
  assert.equal(chromeNoticeModel(chromeEnv(CHROME_ANDROID)).variant, "subtle");
  assert.equal(chromeNoticeModel(chromeEnv(DESKTOP_CHROME)).variant, "subtle");
  assert.equal(chromeNoticeModel(chromeEnv(SAMSUNG)).variant, "warn");
  assert.equal(chromeNoticeModel(chromeEnv(KAKAO)).variant, "warn");
  assert.equal(chromeNoticeModel(chromeEnv(SAFARI_IOS, { SpeechRecognition: undefined, webkitSpeechRecognition: undefined })).variant, "warn");
  assert.equal(
    chromeNoticeModel(chromeEnv(CHROME_ANDROID, { SpeechRecognition: undefined, webkitSpeechRecognition: undefined })).variant,
    "warn",
  );
});

test("dismissed subtle notice hides in Chrome", () => {
  const model = chromeNoticeModel({ ...chromeEnv(CHROME_ANDROID), dismissed: true });
  assert.equal(model.variant, "hidden");
});

test("android warning includes Chrome open action", () => {
  const model = chromeNoticeModel(chromeEnv(SAMSUNG));
  assert.equal(model.showOpenChrome, true);
  assert.match(model.intentUrl, /^intent:\/\//);
  assert.match(model.intentUrl, /com\.android\.chrome/);
});

test("intent builder keeps path and hash", () => {
  const url = "https://user.github.io/app/index.html?q=1#/practice/Q2-01";
  const intent = chromeIntentUrl(url);
  assert.match(intent, /user\.github\.io/);
  assert.match(intent, /browser_fallback_url/);
});

test("in-app browser labels", () => {
  assert.equal(describeChromeNoticeBrowser(KAKAO).id, "kakao");
  assert.equal(describeChromeNoticeBrowser(SAMSUNG).id, "samsung");
  assert.equal(
    describeChromeNoticeBrowser("Mozilla/5.0 (Linux; Android 13; wv) AppleWebKit/537.36").inApp,
    true,
  );
  assert.equal(hasSpeechRecognitionInEnv({ SpeechRecognition: FakeRec }), true);
});

test("iOS Chrome with SR hides the notice", () => {
  const iosChrome =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1";
  assert.equal(
    chromeNoticeModel({
      userAgent: iosChrome,
      SpeechRecognition: FakeRec,
      webkitSpeechRecognition: FakeRec,
    }).variant,
    "hidden",
  );
});

test("iOS Safari without SR uses iOS guidance text", () => {
  const model = chromeNoticeModel({
    userAgent: SAFARI_IOS,
    SpeechRecognition: undefined,
    webkitSpeechRecognition: undefined,
  });
  assert.equal(model.variant, "warn");
  assert.match(model.message, /Android Chrome/);
  assert.equal(model.showOpenChrome, false);
});