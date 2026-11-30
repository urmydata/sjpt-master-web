/**
 * Headless Chrome: practice flow with a fake desktop recognizer (split-index sequence).
 * Run: node tools/e2e-practice-speech.mjs
 */
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8767;
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";
const MERGED = "先約があって行けないんだ次回は是非一緒に行こうね";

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
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (error) => consoleErrors.push(String(error)));

    await page.evaluateOnNewDocument((merged) => {
      class FakeRecognition {
        constructor() {
          this.started = false;
        }
        start() {
          if (this.started) return;
          this.started = true;
          queueMicrotask(() => {
            this.onaudiostart?.();
            this.onresult?.({
              resultIndex: 0,
              results: Object.assign(
                [
                  { 0: { transcript: "行けないんだ" }, isFinal: false, length: 1 },
                  { 0: { transcript: "次回は是非一緒に行こうね" }, isFinal: false, length: 1 },
                ],
                { length: 2 },
              ),
            });
            this.onresult?.({
              resultIndex: 0,
              results: Object.assign([{ 0: { transcript: merged }, isFinal: true, length: 1 }], {
                length: 1,
              }),
            });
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
          this.state = "inactive";
        }
        start() {
          this.state = "recording";
        }
        stop() {
          this.state = "inactive";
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
    }, MERGED);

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
            ai_enabled: false,
            streak_days: 0,
            last_study_date: null,
          },
          history: [],
        }),
      );
    });

    await page.goto(`${base}/#/practice/Q1-01`, { waitUntil: "networkidle0", timeout: 30000 });
    await page.waitForSelector('[data-screen="practice"]', { timeout: 15000 });

    await page.evaluate(() => {
      const start = [...document.querySelectorAll("button")].find(
        (node) => (node.textContent || "").trim() === "시작",
      );
      start?.click();
    });

    await page.waitForFunction(
      () => {
        const caption = document.querySelector(".session-card .timer-caption")?.textContent || "";
        return caption.includes("답변");
      },
      { timeout: 25000 },
    );

    await page.waitForFunction(
      (expected) => {
        const transcript = document.querySelector(".session-card .transcript")?.textContent || "";
        return transcript.includes(expected);
      },
      { timeout: 15000 },
      MERGED,
    );

    const transcript = await page.$eval(".session-card .transcript", (node) => node.textContent || "");
    const tailHits = transcript.match(/次回は是非一緒に行こうね/g) || [];
    if (tailHits.length !== 1) {
      throw new Error(`expected one tail phrase, saw ${tailHits.length}: ${transcript}`);
    }
    if (!transcript.includes(MERGED)) {
      throw new Error(`expected merged phrase in transcript, saw: ${transcript}`);
    }
    if (consoleErrors.length) {
      throw new Error(`console errors: ${consoleErrors.join(" | ")}`);
    }
    console.log("e2e-practice-speech: ok");
  } finally {
    await browser.close().catch(() => {});
    server.kill("SIGTERM");
  }
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});