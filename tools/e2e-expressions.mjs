/**
 * Headless Chrome smoke for expression drills.
 * Run from repo root: node tools/e2e-expressions.mjs
 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8766;
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";

const expressions = JSON.parse(readFileSync(join(root, "data/expressions.json"), "utf8")).expressions;
const part5 = expressions.filter((e) => e.part === 5);
const pick = part5[0];
if (!pick) throw new Error("no part-5 expression for e2e");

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

function installRecognition(transcript) {
  return `(() => {
    const lines = ${JSON.stringify([transcript])};
    let cursor = 0;
    class FakeRecognition {
      constructor() {
        this.lang = "ja-JP";
        this.interimResults = true;
        this.continuous = true;
      }
      start() {
        const text = lines[cursor++] ?? lines[lines.length - 1] ?? "";
        queueMicrotask(() => {
          const event = {
            resultIndex: 0,
            results: [{ 0: { transcript: text }, isFinal: true, length: 1 }],
          };
          this.onresult?.(event);
          queueMicrotask(() => this.onend?.());
        });
      }
      stop() {}
      abort() {}
    }
    window.SpeechRecognition = FakeRecognition;
    window.webkitSpeechRecognition = FakeRecognition;
    navigator.mediaDevices.getUserMedia = async () => ({
      getTracks: () => [{ stop() {} }],
    });
  })();`;
}

async function main() {
  const puppeteer = await loadPuppeteer();
  const launch = puppeteer.default?.launch ?? puppeteer.launch;
  const server = startServer();
  await new Promise((resolve) => setTimeout(resolve, 600));

  const shadowTranscript = pick.examples[0].ja;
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
  const blocked = [];
  try {
    const page = await browser.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (error) => consoleErrors.push(String(error)));
    await page.setRequestInterception(true);
    page.on("request", (req) => {
      const url = req.url();
      if (/webllm|huggingface/i.test(url)) blocked.push(url);
      req.continue();
    });

    await page.evaluateOnNewDocument(installRecognition(shadowTranscript));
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
          },
          history: [],
          expressions: {
            settings: { koja_prep_sec: 5, koja_answer_sec: 8 },
            cards: {},
            session: null,
            sessions: [],
          },
        }),
      );
    });

    await page.goto(`${base}/#/expr?part=5`, { waitUntil: "networkidle0", timeout: 30000 });
    await page.waitForSelector('[data-screen="expr-list"]', { timeout: 15000 });
    await page.click('a.expr-row[href*="' + pick.id + '"]');
    await page.waitForSelector('[data-screen="expr-detail"]', { timeout: 15000 });

    await page.goto(`${base}/#/expr/drill?mode=shadow&retry=${pick.id}`, {
      waitUntil: "networkidle0",
      timeout: 30000,
    });
    await page.waitForSelector('[data-expr-start]', { timeout: 15000 });
    await page.click("[data-expr-start]");
    await page.waitForSelector('[data-screen="expr-result"]', { timeout: 120000 });

    const resultText = await page.$eval('[data-screen="expr-result"]', (el) => el.textContent || "");
    if (!resultText.includes("통과")) throw new Error("shadow item did not pass");
    if (!resultText.includes("표현 드릴은 시험 점수가 아닙니다.")) {
      throw new Error("disclaimer missing on expr-result");
    }
    if (blocked.length) throw new Error(`model fetch during drill: ${blocked.join(", ")}`);

    await page.setViewport({ width: 390, height: 844 });
    await page.goto(`${base}/#/expr?part=5`, { waitUntil: "networkidle0", timeout: 30000 });
    await page.waitForSelector('[data-screen="expr-list"]', { timeout: 15000 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
    if (!overflow) throw new Error("horizontal overflow at 390px");

    await page.evaluateOnNewDocument(installRecognition("と思います"));
    await page.goto(`${base}/#/expr/drill?mode=koja&retry=EXP-P5-01`, {
      waitUntil: "networkidle0",
      timeout: 30000,
    });
    await page.click("[data-expr-start]");
    await page.waitForSelector('[data-screen="expr-result"]', { timeout: 120000 });
    const kojaText = await page.$eval('[data-screen="expr-result"]', (el) => el.textContent || "");
    if (!kojaText.includes("통과")) throw new Error("koja item did not pass");

    await page.evaluateOnNewDocument(() => {
      delete window.SpeechRecognition;
      delete window.webkitSpeechRecognition;
      navigator.mediaDevices.getUserMedia = async () => ({
        getTracks: () => [{ stop() {} }],
      });
    });
    const textExpr = expressions.find((e) => e.id === "EXP-P1-07") ?? pick;
    const typed = textExpr.examples[0].ja;
    await page.goto(`${base}/#/settings`, { waitUntil: "networkidle0", timeout: 30000 });
    await page.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem("sjpt_user_data_v1") || "{}");
      raw.profile.text_input_mode = true;
      localStorage.setItem("sjpt_user_data_v1", JSON.stringify(raw));
    });
    await page.goto(`${base}/#/expr/drill?mode=shadow&retry=${textExpr.id}`, {
      waitUntil: "networkidle0",
      timeout: 30000,
    });
    await page.click("[data-expr-start]");
    await page.waitForSelector("[data-expr-textarea]", { timeout: 20000 });
    await page.type("[data-expr-textarea]", typed);
    await page.click("[data-expr-confirm]");
    await page.waitForSelector('[data-screen="expr-result"]', { timeout: 120000 });

    if (consoleErrors.length) throw new Error(`console errors: ${consoleErrors.join(" | ")}`);
    console.log("e2e-expressions: ok");
  } finally {
    await browser.close().catch(() => {});
    server.kill("SIGTERM");
  }
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});