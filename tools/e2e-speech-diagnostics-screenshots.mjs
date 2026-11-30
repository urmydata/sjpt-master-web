/**
 * Mobile-width screenshots: recognition alert, diagnostics, version banner.
 * Run: node tools/e2e-speech-diagnostics-screenshots.mjs
 */
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8769;
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";
const ARTIFACT_DIR = process.env.CURSOR_ARTIFACTS || "/opt/cursor/artifacts";
const OUT = {
  warming: join(ARTIFACT_DIR, "speech-warming-mobile.png"),
  alert: join(ARTIFACT_DIR, "speech-recognition-alert-mobile.png"),
  diagnostics: join(ARTIFACT_DIR, "speech-diagnostics-mobile.png"),
  version: join(ARTIFACT_DIR, "version-banner-mobile.png"),
};

async function loadPuppeteer() {
  try {
    return await import("puppeteer-core");
  } catch {
    const { execFileSync } = await import("node:child_process");
    execFileSync("npm", ["install", "--no-save", "puppeteer-core@23"], { cwd: root, stdio: "inherit" });
    return await import(join(root, "node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js"));
  }
}

function startServer() {
  return spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], {
    cwd: root,
    stdio: "ignore",
  });
}

/** Screenshot a single on-screen element (not the full viewport). */
async function screenshotElement(page, selector, path) {
  const handle = await page.waitForSelector(selector, { timeout: 20000 });
  await handle.evaluate((el) => el.scrollIntoView({ block: "nearest", inline: "nearest" }));
  await handle.screenshot({ path });
}

/** @param {{ networkError?: boolean }} [opts] Puppeteer-serializable flags (closures do not cross evaluateOnNewDocument). */
function injectSpeechFakes(opts = {}) {
  const fireNetwork = opts.networkError === true;
  class FakeRecognition {
    start() {
      queueMicrotask(() => {
        this.onaudiostart?.();
        if (fireNetwork) this.onerror?.({ error: "network" });
      });
    }
    stop() {
      queueMicrotask(() => this.onend?.());
    }
    abort() {
      this.onend?.();
    }
  }
    window.SpeechRecognition = FakeRecognition;
    window.webkitSpeechRecognition = FakeRecognition;
    navigator.mediaDevices.getUserMedia = async () => ({
      getTracks: () => [{ stop() {}, label: "Fake Default Audio Input" }],
    });
    navigator.permissions = {
      query: async () => ({ state: "granted", onchange: null }),
    };
    window.MediaRecorder = class MediaRecorder {
      constructor(_stream, opts = {}) {
        this.mimeType = opts.mimeType || "audio/webm";
      }
      start() {}
      stop() {
        this.ondataavailable?.({ data: new Blob(["x"], { type: this.mimeType }) });
        this.onstop?.();
      }
      static isTypeSupported() {
        return true;
      }
    };
    window.AudioContext = class AudioContext {
      resume() {
        return Promise.resolve();
      }
      createMediaStreamSource() {
        return { connect() {} };
      }
      createAnalyser() {
        return { fftSize: 2048, getByteTimeDomainData() {} };
      }
      createOscillator() {
        return { frequency: { value: 440 }, connect() {}, start() {}, stop() {} };
      }
      createGain() {
        return { gain: { value: 1 }, connect() {} };
      }
      close() {}
    };
    window.speechSynthesis = {
      getVoices: () => [{ name: "Google 日本語", lang: "ja-JP" }],
      cancel() {},
      speak(utterance) {
        utterance.onend?.();
      },
    };
  window.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
    }
  };
}

async function main() {
  const puppeteer = await loadPuppeteer();
  const launch = puppeteer.default?.launch ?? puppeteer.launch;
  const server = startServer();
  await new Promise((resolve) => setTimeout(resolve, 600));
  await mkdir(ARTIFACT_DIR, { recursive: true });

  const browser = await launch({
    executablePath: CHROME,
    headless: true,
    args: ["--no-sandbox", "--disable-gpu", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
  });

  try {
    const base = `http://127.0.0.1:${PORT}`;

    // Version banner (local builds use __BUILD_SHA__ so the checker skips mismatch; mirror UI)
    const vPage = await browser.newPage();
    await vPage.setViewport({ width: 384, height: 800, deviceScaleFactor: 1 });
    await vPage.goto(`${base}/#/home`, { waitUntil: "networkidle0", timeout: 30000 });
    await vPage.evaluate(() => {
      if (document.getElementById("version-banner")) return;
      const node = document.createElement("div");
      node.id = "version-banner";
      node.className = "version-banner";
      node.setAttribute("role", "status");
      node.append("새 버전이 있어요 · ");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "linkish";
      btn.textContent = "새로고침";
      node.append(btn);
      document.body?.append(node);
    });
    await screenshotElement(vPage, "#version-banner", OUT.version);
    await vPage.close();

    // Warming + alert + diagnostics on practice
    const page = await browser.newPage();
    await page.setViewport({ width: 384, height: 800, deviceScaleFactor: 1 });
    await page.evaluateOnNewDocument(injectSpeechFakes, { networkError: true });
    await page.goto(`${base}/#/settings`, { waitUntil: "networkidle0", timeout: 30000 });
    await page.evaluate(() => {
      localStorage.setItem(
        "sjpt_user_data_v1",
        JSON.stringify({
          profile: {
            selected_level: "중급",
            target_sjpt_level: 6,
            furigana_enabled: true,
            tts_rate: 1,
            text_input_mode: false,
            ai_enabled: false,
            practice_skip_prep: true,
          },
          history: [],
        }),
      );
    });
    await page.goto(`${base}/#/practice/Q1-01`, { waitUntil: "networkidle0", timeout: 30000 });
    await page.waitForSelector('[data-screen="practice"]', { timeout: 15000 });
    await page.evaluate(() => {
      const start = [...document.querySelectorAll("button")].find((n) => (n.textContent || "").trim() === "시작");
      start?.click();
    });
    await page.waitForFunction(
      () => document.querySelector(".session-card .timer-caption")?.textContent === "답변",
      { timeout: 20000 },
    );
    await page.waitForFunction(
      () => {
        const el = document.querySelector(".recognition-alert");
        return Boolean(el && !el.hidden && (el.textContent || "").trim().length > 0);
      },
      { timeout: 10000, polling: 50 },
    );
    await screenshotElement(page, ".recognition-alert", OUT.alert);

    const details = await page.waitForSelector(".recognition-diagnostics summary", { timeout: 5000 });
    await details.click();
    await page.waitForSelector(".recognition-diagnostics .diagnostics-line", { timeout: 5000 });
    await screenshotElement(page, ".recognition-diagnostics", OUT.diagnostics);

    // Warming caption: SR without onaudiostart so the answer window waits for mic.
    const warmPage = await browser.newPage();
    await warmPage.setViewport({ width: 384, height: 800, deviceScaleFactor: 1 });
    await warmPage.evaluateOnNewDocument(() => {
      class FakeRecognition {
        start() {}
        stop() {
          queueMicrotask(() => this.onend?.());
        }
        abort() {
          this.onend?.();
        }
      }
      window.SpeechRecognition = FakeRecognition;
      window.webkitSpeechRecognition = FakeRecognition;
      navigator.mediaDevices.getUserMedia = async () => ({
        getTracks: () => [{ stop() {}, label: "Fake Default Audio Input" }],
      });
      navigator.permissions = { query: async () => ({ state: "granted" }) };
      window.MediaRecorder = class {
        constructor(_s, o = {}) {
          this.mimeType = o.mimeType || "audio/webm";
        }
        start() {}
        stop() {
          this.onstop?.();
        }
        static isTypeSupported() {
          return true;
        }
      };
      window.speechSynthesis = {
        getVoices: () => [],
        cancel() {},
        speak(u) {
          u.onend?.();
        },
      };
      window.SpeechSynthesisUtterance = class {
        constructor(t) {
          this.text = t;
        }
      };
    });
    await warmPage.goto(`${base}/#/practice/Q6-01`, { waitUntil: "networkidle0", timeout: 30000 });
    await warmPage.waitForSelector('[data-screen="practice"]', { timeout: 15000 });
    await warmPage.evaluate(() => {
      const start = [...document.querySelectorAll("button")].find((n) => (n.textContent || "").trim() === "시작");
      start?.click();
    });
    await warmPage.waitForFunction(
      () => (document.querySelector(".session-card .timer-caption")?.textContent || "").includes("마이크 준비"),
      { timeout: 2500 },
    );
    await screenshotElement(warmPage, ".session-card .timer", OUT.warming);
    await warmPage.close();

    console.log(`speech diagnostics screenshots: ${Object.values(OUT).join(", ")}`);
  } finally {
    await browser.close().catch(() => {});
    server.kill("SIGTERM");
  }
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});