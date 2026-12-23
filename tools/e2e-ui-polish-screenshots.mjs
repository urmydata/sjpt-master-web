/**
 * Capture viewport screenshots for mobile UI polish verification.
 * Run: node tools/e2e-ui-polish-screenshots.mjs
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const artifactDir = "/opt/cursor/artifacts";
mkdirSync(artifactDir, { recursive: true });
const PORT = 8769;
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

async function shot(page, name) {
  const path = join(artifactDir, name);
  await page.screenshot({ path, fullPage: false });
  console.log(path);
  return path;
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
  const base = `http://127.0.0.1:${PORT}`;
  try {
    for (const viewport of [
      { tag: "360x800", width: 360, height: 800 },
      { tag: "412x915", width: 412, height: 915 },
    ]) {
      const page = await browser.newPage();
      await page.setViewport(viewport);

      await page.goto(`${base}/#/vocab`, { waitUntil: "networkidle0", timeout: 30000 });
      await page.waitForSelector('[data-screen="vocab-list"]', { timeout: 15000 });
      await shot(page, `vocab-home-${viewport.tag}.png`);

      await page.goto(`${base}/#/vocab/today`, { waitUntil: "networkidle0", timeout: 30000 });
      await page.waitForSelector('[data-screen="vocab-today"]', { timeout: 15000 });
      await shot(page, `vocab-today-initial-${viewport.tag}.png`);
      await page.click("[data-vocab-reveal]");
      await page.waitForSelector(".vocab-back", { timeout: 10000 });
      await shot(page, `vocab-today-revealed-${viewport.tag}.png`);

      await page.goto(`${base}/#/practice/Q2-18`, { waitUntil: "networkidle0", timeout: 30000 });
      await page.waitForSelector('[data-screen="practice"] figure.visual img', { timeout: 15000 });
      await shot(page, `practice-Q2-18-${viewport.tag}.png`);

      await page.close();
    }
    console.log("e2e-ui-polish-screenshots: ok");
  } finally {
    await browser.close().catch(() => {});
    server.kill("SIGTERM");
  }
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});