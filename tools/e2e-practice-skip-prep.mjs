/**
 * Headless Chrome: practice prep skip at a narrow viewport.
 * Run: node tools/e2e-practice-skip-prep.mjs
 */
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8768;
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";
const ARTIFACT_DIR = process.env.CURSOR_ARTIFACTS || "/opt/cursor/artifacts";
const SCREENSHOT = join(ARTIFACT_DIR, "practice-prep-mobile.png");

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

async function main() {
  const puppeteer = await loadPuppeteer();
  const launch = puppeteer.default?.launch ?? puppeteer.launch;
  const server = startServer();
  await new Promise((resolve) => setTimeout(resolve, 600));

  const browser = await launch({
    executablePath: CHROME,
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
    ],
  });

  const consoleErrors = [];
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 384, height: 800, deviceScaleFactor: 1 });
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (error) => consoleErrors.push(String(error)));

    await page.evaluateOnNewDocument(() => {
      class FakeRecognition {
        start() {
          queueMicrotask(() => {
            this.onaudiostart?.();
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
        getTracks: () => [{ stop() {} }],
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
        constructor() {
          this.destination = {};
        }
        resume() {
          return Promise.resolve();
        }
        createMediaStreamSource() {
          return { connect() {} };
        }
        createAnalyser() {
          return {
            fftSize: 2048,
            getByteTimeDomainData(buffer) {
              buffer.fill(128);
            },
          };
        }
        createOscillator() {
          return {
            frequency: { value: 440 },
            connect() {},
            start() {},
            stop() {},
          };
        }
        createGain() {
          return { gain: { value: 1 }, connect() {} };
        }
        close() {}
      };
      window.speechSynthesis = {
        getVoices: () => [{ name: "Google 日本語", lang: "ja-JP" }],
        cancel() {},
        resume() {},
        speak(utterance) {
          utterance.onend?.();
        },
      };
      window.SpeechSynthesisUtterance = class {
        constructor(text) {
          this.text = text;
        }
      };
    });

    const base = `http://127.0.0.1:${PORT}`;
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
            practice_skip_prep: false,
            ai_enabled: false,
            streak_days: 0,
            last_study_date: null,
          },
          history: [],
        }),
      );
    });

    await page.goto(`${base}/#/practice/Q6-01`, { waitUntil: "networkidle0", timeout: 30000 });
    await page.waitForSelector('[data-screen="practice"]', { timeout: 15000 });

    await page.evaluate(() => {
      const start = [...document.querySelectorAll("button")].find(
        (node) => (node.textContent || "").trim() === "시작",
      );
      start?.click();
    });

    await page.waitForFunction(
      () =>
        (document.querySelector(".session-card .timer-caption")?.textContent || "").includes("준비"),
      { timeout: 15000 },
    );

    await mkdir(ARTIFACT_DIR, { recursive: true });
    await page.screenshot({ path: SCREENSHOT, fullPage: true });
    await writeFile(join(ARTIFACT_DIR, "practice-prep-mobile-path.txt"), `${SCREENSHOT}\n`);

    await page.waitForSelector(".session-flow-actions button", { timeout: 5000 });
    const clicked = await page.evaluate(() => {
      const btn = document.querySelector(".session-flow-actions button");
      if (!btn || (btn.textContent || "").trim() !== "바로 답변 시작") return false;
      btn.click();
      return true;
    });
    if (!clicked) {
      throw new Error("expected skip prep button 바로 답변 시작");
    }

    const recordingStarted = await page.waitForFunction(
      () =>
        (document.querySelector(".session-card .timer-caption")?.textContent || "").includes("답변"),
      { timeout: 15000 },
    );
    if (!recordingStarted) {
      throw new Error("recording did not start within 1s after skip");
    }

    if (consoleErrors.length) {
      throw new Error(`console errors: ${consoleErrors.join(" | ")}`);
    }
    console.log(`e2e-practice-skip-prep: ok (screenshot ${SCREENSHOT})`);
  } finally {
    await browser.close().catch(() => {});
    server.kill("SIGTERM");
  }
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});