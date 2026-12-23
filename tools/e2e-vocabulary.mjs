/**
 * Headless Chrome smoke for the vocabulary tab.
 * Run from repo root: node tools/e2e-vocabulary.mjs
 */
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8767;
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

function installRecognition(transcript) {
  return `(() => {
    class FakeRecognition {
      constructor() {
        this.lang = "ja-JP";
        this.interimResults = true;
      }
      start() {
        queueMicrotask(() => {
          this.onstart?.();
          const event = {
            resultIndex: 0,
            results: [{ 0: { transcript: ${JSON.stringify(transcript)} }, isFinal: true, length: 1 }],
          };
          this.onresult?.(event);
        });
      }
      stop() { this.onend?.(); }
      abort() {}
    }
    window.SpeechRecognition = FakeRecognition;
    window.webkitSpeechRecognition = FakeRecognition;
  })();`;
}

async function noOverflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
}

async function main() {
  const puppeteer = await loadPuppeteer();
  const launch = puppeteer.default?.launch ?? puppeteer.launch;
  const server = startServer();
  await new Promise((resolve) => setTimeout(resolve, 600));
  const browser = await launch({
    executablePath: CHROME,
    headless: true,
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
  });
  const consoleErrors = [];
  try {
    const page = await browser.newPage();
    page.on("pageerror", (error) => consoleErrors.push(String(error)));
    await page.evaluateOnNewDocument(installRecognition("ななにん"));
    const base = `http://127.0.0.1:${PORT}`;

    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(`${base}/#/vocab`, { waitUntil: "networkidle0", timeout: 30000 });
    await page.waitForSelector('[data-screen="vocab-list"]', { timeout: 15000 });
    const nav = await page.$eval("nav.nav", (el) => el.textContent || "");
    if (!nav.includes("표현·단어")) throw new Error("nav missing 표현·단어");
    if (!(await noOverflow(page))) throw new Error("horizontal overflow at 1280px");

    await page.goto(`${base}/#/expr`, { waitUntil: "networkidle0", timeout: 30000 });
    await page.waitForSelector('[data-screen="expr-list"]', { timeout: 15000 });

    await page.setViewport({ width: 360, height: 740 });
    await page.goto(`${base}/#/vocab`, { waitUntil: "networkidle0", timeout: 30000 });
    await page.waitForSelector('[data-screen="vocab-list"]', { timeout: 15000 });
    if (!(await noOverflow(page))) throw new Error("horizontal overflow at 360px");

    await page.goto(`${base}/#/vocab/today`, { waitUntil: "networkidle0", timeout: 30000 });
    await page.waitForSelector('[data-screen="vocab-drill"]', { timeout: 15000 });
    const gradeBox = await page.$eval("[data-vocab-grade]", (el) => {
      const rect = el.getBoundingClientRect();
      return { width: rect.width, buttons: el.querySelectorAll("button").length };
    });
    if (gradeBox.buttons !== 3) throw new Error("self-grade buttons missing");
    if (gradeBox.width > 360) throw new Error("grade row wider than 360px");

    await page.click("[data-vocab-start]");
    await page.waitForSelector("[data-vocab-grade]", { timeout: 15000 });
    await page.click("[data-vocab-grade] button");

    await page.goto(`${base}/#/practice/Q2-02`, { waitUntil: "networkidle0", timeout: 30000 });
    await page.waitForSelector('[data-screen="practice"]', { timeout: 15000 });
    const practiceText = await page.$eval('[data-screen="practice"]', (el) => el.textContent || "");
    if (practiceText.includes("null")) throw new Error("practice screen still shows null");
    const imgWidth = await page.$eval("figure.visual img", (img) => img.getBoundingClientRect().width);
    if (imgWidth < 260) throw new Error(`practice image too narrow: ${imgWidth}`);

    await page.goto(`${base}/#/practice/Q3-01`, { waitUntil: "networkidle0", timeout: 30000 });
    await page.waitForSelector('[data-screen="practice"]', { timeout: 15000 });
    const part6Meta = await page.$eval('[data-screen="practice"] .meta', (el) => el.textContent || "");
    if (part6Meta.includes("반말") || part6Meta.includes("です・ます") || part6Meta.includes("경어")) {
      throw new Error("Part 6 practice revealed the register badge before answering");
    }

    if (consoleErrors.length) throw new Error(`console errors: ${consoleErrors.join(" | ")}`);
    console.log("e2e-vocabulary: ok");
  } finally {
    await browser.close().catch(() => {});
    server.kill("SIGTERM");
  }
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});
