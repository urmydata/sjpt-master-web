/**
 * Browser guidance for speech recognition (Chrome on mobile).
 */

export const CHROME_NOTICE_DISMISS_KEY = "sjpt_chrome_notice_dismissed";

export const CHROME_NOTICE_TEXT_DEFAULT =
  "🎙️ 음성 인식이 잘 되도록 Chrome으로 접속해 주세요.";

export const CHROME_NOTICE_TEXT_IOS =
  "🎙️ 음성 인식은 Android Chrome이나 PC Chrome에서 가장 잘 동작해요.";

function isInAppBrowser(text, lower) {
  if (/kakaotalk/i.test(text)) return true;
  if (/naver/i.test(lower) && /inapp/i.test(lower)) return true;
  if (/line\//i.test(text)) return true;
  if (/instagram/i.test(lower)) return true;
  if (/\bband\//i.test(text)) return true;
  if (/; wv\)/i.test(text)) return true;
  return false;
}

/**
 * @param {string} ua
 */
export function describeChromeNoticeBrowser(ua) {
  const text = String(ua || "");
  const lower = text.toLowerCase();
  const samsung = /SamsungBrowser\/([\d.]+)/.exec(text);
  const chromium = /Chrome\/([\d.]+)/.exec(text);
  const android = /android/i.test(text);
  const ios = /iPhone|iPad|iPod/.test(text);
  const inApp = isInAppBrowser(text, lower);

  if (inApp && /kakaotalk/i.test(text)) {
    return { id: "kakao", label: "카카오톡", android, ios, chromium: chromium?.[1] ?? "", inApp: true };
  }
  if (inApp && /naver/i.test(lower)) {
    return { id: "naver", label: "네이버", android, ios, chromium: chromium?.[1] ?? "", inApp: true };
  }
  if (inApp && /line\//i.test(text)) {
    return { id: "line", label: "LINE", android, ios, chromium: chromium?.[1] ?? "", inApp: true };
  }
  if (inApp) {
    return { id: "inapp", label: "인앱 브라우저", android, ios, chromium: chromium?.[1] ?? "", inApp: true };
  }
  if (samsung) {
    return { id: "samsung", label: `삼성 인터넷 ${samsung[1]}`, android, ios, chromium: chromium?.[1] ?? "", inApp: false };
  }
  if (/firefox\//i.test(text)) {
    return { id: "firefox", label: "Firefox", android, ios, chromium: "", inApp: false };
  }
  if (/crios\//i.test(text)) {
    return { id: "chrome", label: `Chrome iOS ${chromium?.[1] ?? ""}`, android: false, ios: true, chromium: chromium?.[1] ?? "", inApp: false };
  }
  if (chromium && android && !samsung) {
    return { id: "chrome", label: `Chrome ${chromium[1]}`, android, ios, chromium: chromium[1], inApp: false };
  }
  if (chromium && !ios) {
    return { id: "chrome", label: `Chrome ${chromium[1]}`, android: false, ios, chromium: chromium[1], inApp: false };
  }
  if (/safari\//i.test(text) && !chromium) {
    return { id: "safari", label: ios ? "Safari (iOS)" : "Safari", android, ios, chromium: "", inApp: false };
  }
  return { id: "other", label: "기타 브라우저", android, ios, chromium: chromium?.[1] ?? "", inApp: false };
}

/**
 * @param {object} [env]
 */
export function hasSpeechRecognitionInEnv(env = {}) {
  if (typeof env.SpeechRecognition === "function") return true;
  if (typeof env.webkitSpeechRecognition === "function") return true;
  return false;
}

/**
 * @param {object} [opts]
 * @returns {{ variant: "hidden" | "subtle" | "warn", message: string, showOpenChrome: boolean, showDismiss: boolean, intentUrl: string }}
 */
export function chromeNoticeModel(opts = {}) {
  const ua = String(opts.userAgent ?? "");
  const browser = describeChromeNoticeBrowser(ua);
  const hasSr = hasSpeechRecognitionInEnv(opts);
  const dismissed = opts.dismissed === true;
  const href = String(opts.pageUrl ?? "");
  const isChrome = browser.id === "chrome";
  const warn = !isChrome || !hasSr;

  if (browser.ios && hasSr && isChrome) {
    return { variant: "hidden", message: "", showOpenChrome: false, showDismiss: false, intentUrl: "" };
  }

  if (!warn && dismissed) {
    return { variant: "hidden", message: "", showOpenChrome: false, showDismiss: false, intentUrl: "" };
  }

  const variant = warn ? "warn" : "subtle";
  const message = browser.ios && warn ? CHROME_NOTICE_TEXT_IOS : CHROME_NOTICE_TEXT_DEFAULT;
  const showOpenChrome = warn && browser.android && !browser.ios && Boolean(href);
  const intentUrl = showOpenChrome ? chromeIntentUrl(href) : "";
  return {
    variant,
    message,
    showOpenChrome,
    showDismiss: !warn,
    intentUrl,
  };
}

/**
 * @param {string} href
 * @returns {string}
 */
export function chromeIntentUrl(href) {
  try {
    const url = new URL(href);
    const scheme = (url.protocol || "https:").replace(/:$/, "");
    const hostPath = `${url.host}${url.pathname}${url.search}${url.hash || ""}`;
    const fallback = encodeURIComponent(href);
    return `intent://${hostPath}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${fallback};end`;
  } catch {
    return "";
  }
}

/**
 * @param {Storage} [storage]
 */
export function readChromeNoticeDismissed(storage = defaultChromeStorage()) {
  try {
    return storage.getItem(CHROME_NOTICE_DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * @param {boolean} value
 * @param {Storage} [storage]
 */
export function writeChromeNoticeDismissed(value, storage = defaultChromeStorage()) {
  try {
    if (value) storage.setItem(CHROME_NOTICE_DISMISS_KEY, "1");
    else storage.removeItem(CHROME_NOTICE_DISMISS_KEY);
  } catch {
    /* private mode */
  }
}

function defaultChromeStorage() {
  if (typeof globalThis.localStorage !== "undefined") return globalThis.localStorage;
  return { getItem() { return null; }, setItem() {}, removeItem() {} };
}