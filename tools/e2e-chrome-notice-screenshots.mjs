/**
 * Mobile-width screenshots for Chrome notice (subtle + warning UAs).
 */
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

async function loadPuppeteer() {
  try {
    return await import("puppeteer-core");
  } catch {
    const { execFileSync } = await import("node:child_process");
    execFileSync("npm", ["install", "--no-save", "puppeteer-core@23"], { cwd: ROOT, stdio: "inherit" });
    return await import(join(ROOT, "node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js"));
  }
}
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";
const ARTIFACT_DIR = "/opt/cursor/artifacts";
const OUT = {
  chrome: join(ARTIFACT_DIR, "chrome-notice-chrome-android.png"),
  samsung: join(ARTIFACT_DIR, "chrome-notice-samsung-android.png"),
};

const CHROME_ANDROID =
  "Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const SAMSUNG =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/31.0 Chrome/148.0.0.0 Mobile Safari/537.36";

async function serve(port) {
  const proc = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], {
    cwd: ROOT,
    stdio: "ignore",
  });
  return proc;
}

async function screenshot(page, selector, path) {
  const el = await page.waitForSelector(selector, { timeout: 15000 });
  await el.screenshot({ path });
}

async function shotForUa(puppeteer, userAgent, path, label) {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ["--no-sandbox", "--disable-gpu"],
    defaultViewport: { width: 390, height: 844 },
  });
  const page = await browser.newPage();
  await page.setUserAgent(userAgent);
  await page.goto("http://127.0.0.1:4173/index.html#/", { waitUntil: "networkidle0" });
  await page.waitForSelector("#chrome-notice", { timeout: 15000 });
  const variant = await page.$eval("#chrome-notice", (node) => node.dataset.noticeVariant);
  if (label === "chrome" && variant !== "subtle") {
    throw new Error(`expected subtle chrome notice, got ${variant}`);
  }
  if (label === "samsung" && variant !== "warn") {
    throw new Error(`expected warn chrome notice, got ${variant}`);
  }
  await screenshot(page, "#chrome-notice", path);
  await browser.close();
}

const puppeteer = await loadPuppeteer();
const server = await serve(4173);
try {
  await mkdir(ARTIFACT_DIR, { recursive: true });
  await shotForUa(puppeteer, CHROME_ANDROID, OUT.chrome, "chrome");
  await shotForUa(puppeteer, SAMSUNG, OUT.samsung, "samsung");
  console.log(JSON.stringify(OUT, null, 2));
} finally {
  server.kill("SIGTERM");
}