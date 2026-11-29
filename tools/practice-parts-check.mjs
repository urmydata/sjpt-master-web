/**
 * Headless practice smoke: one item per official part (desktop + 360px).
 * Run: node tools/practice-parts-check.mjs
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const artifactDir = "/opt/cursor/artifacts";
mkdirSync(artifactDir, { recursive: true });
const PORT = 8766;
const CHROME = process.env.CHROME_PATH || "/usr/local/bin/google-chrome";

const PART_ITEMS = [
  { part: 1, id: "Q1-01" },
  { part: 2, id: "Q2-01" },
  { part: 3, id: "Q3N-01" },
  { part: 4, id: "Q4N-01" },
  { part: 5, id: "Q6-01" },
  { part: 6, id: "Q4-01" },
  { part: 7, id: "Q5-01" },
];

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

async function assertPractice(page, item) {
  await page.goto(`http://127.0.0.1:${PORT}/#/practice/${item.id}`, {
    waitUntil: "networkidle0",
    timeout: 30000,
  });
  await page.waitForSelector('[data-screen="practice"]', { timeout: 15000 });
  const info = await page.evaluate((part) => {
    const body = document.querySelector('[data-screen="practice"] .question');
    const text = body?.textContent || "";
    const marks = document.querySelectorAll(".part4-marks").length;
    const brokenImgs = [...document.querySelectorAll("img")].filter((img) => !img.getAttribute("src") || img.src === "");
    const connectorJa = text.includes("そこで (");
    const guideText = [...document.querySelectorAll(".question-guides li")].map((node) => node.textContent || "").join("\n");
    const timedGuide = /\d+초/.test(guideText) || guideText.includes("0–6");
    const meta = document.querySelector(".meta")?.textContent || "";
    const guides = document.querySelectorAll(".question-guides li").length;
    return { text, marks, brokenImgs: brokenImgs.length, connectorJa, timedGuide, meta, guides };
  }, item.part);

  if (info.marks > 0) throw new Error(`${item.id}: part4 marks UI still present`);
  if (info.brokenImgs > 0) throw new Error(`${item.id}: broken image element`);
  if (info.timedGuide) throw new Error(`${item.id}: timed guide text found`);
  if (item.part === 7 && info.connectorJa) throw new Error(`${item.id}: connector answer key visible`);
  if (item.part === 6 && info.guides < 3) throw new Error(`${item.id}: expected three guides`);
  if (item.part === 3 && !info.meta.includes("상대")) throw new Error(`${item.id}: missing interlocutor in meta`);
  if (!info.meta.includes(`Part ${item.part}`)) throw new Error(`${item.id}: missing part label`);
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

  const report = [];
  try {
    for (const viewport of [
      { name: "desktop", width: 1280, height: 800 },
      { name: "mobile-360", width: 360, height: 740 },
    ]) {
      const page = await browser.newPage();
      await page.setViewport(viewport);
      for (const item of PART_ITEMS) {
        await assertPractice(page, item);
        const file = join(artifactDir, `practice-part${item.part}-${viewport.name}.png`);
        await page.screenshot({ path: file, fullPage: true });
        report.push({ viewport: viewport.name, part: item.part, id: item.id, screenshot: file });
      }
      await page.close();
    }
    writeFileSync(join(artifactDir, "practice-parts-check.json"), JSON.stringify(report, null, 2));
    console.log("practice-parts-check ok");
    for (const row of report) console.log(`${row.viewport} part ${row.part} ${row.id} → ${row.screenshot}`);
  } finally {
    await browser.close();
    server.kill("SIGTERM");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});