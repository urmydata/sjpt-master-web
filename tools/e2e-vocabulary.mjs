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

async function assertQuestionImage(page, selector, id) {
  const info = await page.$eval(selector, (img) => ({
    src: img.getAttribute("src") || "",
    loading: img.getAttribute("loading"),
    decoding: img.getAttribute("decoding"),
    width: img.getAttribute("width"),
    height: img.getAttribute("height"),
    naturalWidth: img.naturalWidth,
    rendered: img.getBoundingClientRect().width,
  }));
  if (!info.src.endsWith(`assets/img/${id}.webp`)) throw new Error(`${id} image src ${info.src}`);
  if (info.loading !== "lazy" || info.decoding !== "async") throw new Error(`${id} image missing lazy/async`);
  if (info.width !== "1600" || info.height !== "1200") throw new Error(`${id} image missing 1600x1200 attrs`);
  if (!info.naturalWidth) {
    await page.$eval(selector, (img) => img.decode?.() ?? Promise.resolve());
  }
  const decoded = await page.$eval(selector, (img) => img.naturalWidth);
  if (decoded !== 1600) throw new Error(`${id} decoded width ${decoded}`);
  if (info.rendered < 200) throw new Error(`${id} rendered too narrow: ${info.rendered}`);
  return info;
}

async function assertPart6Practice(page, base, viewport) {
  await page.goto(`${base}/#/practice/Q3-01`, { waitUntil: "networkidle0", timeout: 30000 });
  await page.waitForSelector('[data-screen="practice"]', { timeout: 15000 });
  const part6Meta = await page.$eval('[data-screen="practice"] .meta', (el) => el.textContent || "");
  if (part6Meta.includes("반말") || part6Meta.includes("です・ます") || part6Meta.includes("경어")) {
    throw new Error("Part 6 practice revealed the register badge before answering");
  }
  await page.waitForSelector("figure.visual img", { timeout: 15000 });
  await assertQuestionImage(page, "figure.visual img", "Q3-01");
  const order = await page.$eval('[data-screen="practice"]', (screen) => {
    const figure = screen.querySelector("figure.visual");
    const situation = screen.querySelector("p.situation");
    if (!figure || !situation) return "missing";
    return figure.compareDocumentPosition(situation) & Node.DOCUMENT_POSITION_FOLLOWING ? "ok" : "after";
  });
  if (order !== "ok") throw new Error(`Part 6 practice image is not above the situation at ${viewport}px`);
  if (!(await noOverflow(page))) throw new Error(`horizontal overflow on Part 6 practice at ${viewport}px`);
}

async function assertPart6Exam(page, base, viewport) {
  await page.goto(`${base}/#/exam`, { waitUntil: "networkidle0", timeout: 30000 });
  await page.waitForSelector('[data-screen="exam-setup"]', { timeout: 15000 });
  const discard = await page.$("[data-exam-resume] button.secondary");
  if (discard) {
    await discard.click();
    await page.waitForSelector('[data-screen="exam-setup"]', { timeout: 15000 });
  }
  await page.evaluate(() => {
    const radio = [...document.querySelectorAll('input[type="radio"]')].find((node) => node.value === "manual");
    radio?.click();
  });
  await page.waitForSelector('.exam-pick input[type="checkbox"]', { timeout: 15000 });
  await page.evaluate(() => {
    const box = [...document.querySelectorAll('.exam-pick input[type="checkbox"]')]
      .find((node) => node.parentElement?.textContent?.includes("Q3-01"));
    if (box && !box.checked) box.click();
  });
  await page.waitForFunction(() => {
    const start = document.querySelector("[data-exam-start]");
    return start && !start.disabled;
  }, { timeout: 15000 });
  await page.click("[data-exam-start]");
  await page.waitForSelector('[data-screen="exam-run"] figure.exam-figure img', { timeout: 30000 });
  await assertQuestionImage(page, "figure.exam-figure img", "Q3-01");
  const order = await page.$eval('[data-screen="exam-run"] article.card', (card) => {
    const figure = card.querySelector("figure.exam-figure");
    const situation = [...card.querySelectorAll("p")].find((node) => (node.textContent || "").includes("친구"));
    if (!figure || !situation) return "missing";
    return figure.compareDocumentPosition(situation) & Node.DOCUMENT_POSITION_FOLLOWING ? "ok" : "after";
  });
  if (order !== "ok") throw new Error(`Part 6 exam image is not above the situation at ${viewport}px`);
  if (!(await noOverflow(page))) throw new Error(`horizontal overflow on Part 6 exam at ${viewport}px`);
  await page.click("[data-exam-quit]");
  await page.waitForSelector('[data-screen="exam-report"], [data-screen="exam-setup"]', { timeout: 20000 });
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
    page.on("pageerror", (error) => consoleErrors.push(String(error)));
    await page.evaluateOnNewDocument(installRecognition("ななにん"));
    await page.evaluateOnNewDocument(() => {
      navigator.mediaDevices.getUserMedia = async () => ({
        getTracks: () => [{ stop() {} }],
      });
    });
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
    await page.waitForSelector('[data-screen="vocab-today"], [data-screen="vocab-drill"]', { timeout: 15000 });
    if (await page.$("[data-vocab-grade]")) {
      throw new Error("self-grade row visible before answer reveal");
    }

    await page.waitForSelector("[data-vocab-start]", { timeout: 15000 });
    await page.click("[data-vocab-reveal]");
    const gradeBox = await page.$eval("[data-vocab-grade]", (el) => {
      const rect = el.getBoundingClientRect();
      return { width: rect.width, buttons: el.querySelectorAll("button").length };
    });
    if (gradeBox.buttons !== 3) throw new Error("self-grade buttons missing");
    if (gradeBox.width > 360) throw new Error("grade row wider than 360px");
    await page.click("[data-vocab-grade] button");

    await page.goto(`${base}/#/practice/Q2-02`, { waitUntil: "networkidle0", timeout: 30000 });
    await page.waitForSelector('[data-screen="practice"]', { timeout: 15000 });
    const practiceText = await page.$eval('[data-screen="practice"]', (el) => el.textContent || "");
    if (practiceText.includes("null")) throw new Error("practice screen still shows null");
    const imgWidth = await page.$eval("figure.visual img", (img) => img.getBoundingClientRect().width);
    if (imgWidth < 260) throw new Error(`practice image too narrow: ${imgWidth}`);
    const part2Order = await page.$eval('[data-screen="practice"] .question', (question) => {
      const figure = question.querySelector("figure.visual");
      const ja = question.querySelector(".ja");
      if (!figure || !ja) return "missing";
      return figure.compareDocumentPosition(ja) & Node.DOCUMENT_POSITION_FOLLOWING ? "ok" : "after";
    });
    if (part2Order !== "ok") throw new Error("Part 2 practice image is not above the question text");

    await assertPart6Practice(page, base, 360);
    await page.setViewport({ width: 1280, height: 800 });
    await assertPart6Practice(page, base, 1280);
    await page.goto(`${base}/#/practice/Q2-17`, { waitUntil: "networkidle0", timeout: 30000 });
    await page.waitForSelector("figure.visual img", { timeout: 15000 });
    await assertQuestionImage(page, "figure.visual img", "Q2-17");

    await page.setViewport({ width: 360, height: 740 });
    await assertPart6Exam(page, base, 360);
    await page.setViewport({ width: 1280, height: 800 });
    await assertPart6Exam(page, base, 1280);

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
