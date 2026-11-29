/**
 * Headless Chrome smoke: text practice → rule comment on #/result.
 * Run from repo root: node tools/e2e-result.mjs
 * Requires google-chrome and puppeteer-core (npx installs it on first run).
 */
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8765;
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";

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
  const child = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], {
    cwd: root,
    stdio: "ignore",
  });
  return child;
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

    await page.evaluateOnNewDocument(() => {
      class FakeRecognition {
        start() {
          queueMicrotask(() => this.onend?.());
        }
        stop() {}
        abort() {}
      }
      window.SpeechRecognition = FakeRecognition;
      window.webkitSpeechRecognition = FakeRecognition;
      navigator.mediaDevices.getUserMedia = async () => ({
        getTracks: () => [{ stop() {} }],
      });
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
            text_input_mode: true,
            ai_enabled: false,
            streak_days: 0,
            last_study_date: null,
          },
          history: [],
        }),
      );
    });

    await page.goto(`${base}/#/practice/Q3-01`, { waitUntil: "networkidle0", timeout: 30000 });
    await page.waitForSelector('[data-screen="practice"]', { timeout: 15000 });
    await page.waitForSelector("textarea[lang='ja']", { timeout: 15000 });

    const panelCount = await page.$$eval("[data-practice-flow]", (nodes) => nodes.length);
    const clockCount = await page.$$eval(".timer-clock", (nodes) => nodes.length);
    if (panelCount !== 0) throw new Error(`expected 0 auto panels, saw ${panelCount}`);
    if (clockCount !== 1) throw new Error(`expected 1 timer clock, saw ${clockCount}`);

    await page.focus("textarea[lang='ja']");
    await page.evaluate(() => {
      const area = document.querySelector("textarea[lang='ja']");
      area.value = "予定います。私は行きますだよ。";
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });

    await page.evaluate(() => {
      const button = [...document.querySelectorAll("button")].find((node) => node.textContent.includes("결과 보기"));
      button?.click();
    });

    await page.waitForFunction(() => location.hash === "#/result", { timeout: 20000 });
    await page.waitForFunction(
      () => {
        const card = document.querySelector('[data-ai="rules"]');
        if (!card) return false;
        return card.textContent.includes("규칙 수정") && card.textContent.includes("予定があります");
      },
      { timeout: 120000 },
    );

    const findings = await page.$$eval(".findings li", (items) => items.map((item) => item.textContent || ""));
    if (!findings.some((line) => /[\uac00-\ud7a3]/.test(line))) {
      throw new Error("Korean finding explanations missing on #/result");
    }
    if (consoleErrors.length) {
      throw new Error(`console errors: ${consoleErrors.join(" | ")}`);
    }
    console.log("e2e-result: ok");
  } finally {
    await browser.close().catch(() => {});
    server.kill("SIGTERM");
  }
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});