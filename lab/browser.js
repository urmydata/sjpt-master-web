/**
 * Samsung Internet includes "Chrome/" and "Safari/" in its UA.
 * Check SamsungBrowser before those tokens.
 */
export function describeBrowser(ua) {
  const text = String(ua || "");
  const samsung = /SamsungBrowser\/([\d.]+)/.exec(text);
  const chromium = /Chrome\/([\d.]+)/.exec(text);
  const edge = /Edg\/([\d.]+)/.exec(text);
  const firefox = /Firefox\/([\d.]+)/.exec(text);
  const ios = /iPhone|iPad|iPod/.test(text);

  if (samsung) {
    return {
      id: "samsung",
      label: `삼성 인터넷 ${samsung[1]}`,
      chromium: chromium ? chromium[1] : "",
    };
  }
  if (edge) {
    return { id: "edge", label: `Edge ${edge[1]}`, chromium: chromium ? chromium[1] : "" };
  }
  if (firefox) {
    return { id: "firefox", label: `Firefox ${firefox[1]}`, chromium: "" };
  }
  if (chromium && !ios) {
    return { id: "chrome", label: `Chrome ${chromium[1]}`, chromium: chromium[1] };
  }
  if (/Safari\//.test(text) && !chromium) {
    return { id: "safari", label: ios ? "Safari (iOS)" : "Safari", chromium: "" };
  }
  return { id: "other", label: "기타 브라우저", chromium: chromium ? chromium[1] : "" };
}

/** WebLLM weight caches must survive the "reload scripts" button. */
export function isModelWeightCache(name) {
  return /webllm/i.test(String(name || ""));
}
