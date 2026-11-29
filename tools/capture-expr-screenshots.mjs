/**
 * Capture expression UI screenshots for PR artifacts.
 * Run: node tools/capture-expr-screenshots.mjs
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const artifacts = "/opt/cursor/artifacts";
const PORT = 8777;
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
  return spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], {
    cwd: root,
    stdio: "ignore",
  });
}

function seedState() {
  return JSON.stringify({
    profile: {
      selected_level: "중급",
      target_sjpt_level: 6,
      furigana_enabled: true,
      tts_rate: 1,
      text_input_mode: true,
      ai_enabled: false,
    },
    history: [],
    expressions: {
      settings: { koja_prep_sec: 3, koja_answer_sec: 8 },
      cards: {
        "EXP-P1-01": { box: 1, due_at: 0, last: "fail" },
        "EXP-P5-01": { box: 2, due_at: Date.now() - 1000 },
      },
      session: null,
      sessions: [],
    },
  });
}

async function snap(page, name) {
  await page.screenshot({ path: join(artifacts, name), fullPage: true });
}

async function main() {
  mkdirSync(artifacts, { recursive: true });
  const puppeteer = await loadPuppeteer();
  const launch = puppeteer.default?.launch ?? puppeteer.launch;
  const server = startServer();
  await new Promise((resolve) => setTimeout(resolve, 600));
  const browser = await launch({
    executablePath: CHROME,
    headless: true,
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
  });
  try {
    const page = await browser.newPage();
    const base = `http://127.0.0.1:${PORT}`;
    await page.evaluateOnNewDocument(() => {
      window.SpeechRecognition = class {
        start() {}
        stop() {}
        abort() {}
      };
      navigator.mediaDevices.getUserMedia = async () => ({ getTracks: () => [{ stop() {} }] });
    });

    for (const [width, suffix] of [[1280, "1280"], [360, "360"]]) {
      await page.setViewport({ width, height: width === 360 ? 800 : 900 });
      await page.goto(`${base}/#/settings`, { waitUntil: "networkidle0", timeout: 30000 });
      await page.evaluate((raw) => localStorage.setItem("sjpt_user_data_v1", raw), seedState());

      await page.goto(`${base}/#/expr`, { waitUntil: "networkidle0", timeout: 30000 });
      await page.waitForSelector('[data-screen="expr-list"]', { timeout: 15000 });
      await snap(page, `expr-list-${suffix}.png`);

      await page.goto(`${base}/#/expr/EXP-P1-01`, { waitUntil: "networkidle0", timeout: 30000 });
      await page.waitForSelector('[data-screen="expr-detail"]', { timeout: 15000 });
      await snap(page, `expr-detail-EXP-P1-01-${suffix}.png`);

      await page.goto(`${base}/#/expr/review`, { waitUntil: "networkidle0", timeout: 30000 });
      await page.waitForSelector('[data-screen="expr-review"]', { timeout: 15000 });
      await snap(page, `expr-review-${suffix}.png`);

      if (suffix === "360") {
        await page.goto(`${base}/#/practice/Q1-01`, { waitUntil: "networkidle0", timeout: 30000 });
        await page.waitForSelector('[data-screen="practice"]', { timeout: 15000 });
        await snap(page, `practice-Q1-01-360.png`);
      }
    }

    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(`${base}/#/settings`, { waitUntil: "networkidle0" });
    await page.evaluate((raw) => localStorage.setItem("sjpt_user_data_v1", raw), seedState());
    await page.goto(`${base}/#/expr/drill?mode=cloze&retry=EXP-P1-01`, { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-expr-start]", { timeout: 15000 });
    await page.click("[data-expr-start]");
    await page.waitForSelector("[data-expr-prompt]", { timeout: 15000 });
    await new Promise((r) => setTimeout(r, 500));
    await snap(page, "expr-drill-cloze-prompt-1280.png");

    await page.setViewport({ width: 360, height: 800 });
    await snap(page, "expr-drill-cloze-prompt-360.png");

    console.log("screenshots saved under", artifacts);
  } finally {
    await browser.close().catch(() => {});
    server.kill("SIGTERM");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});