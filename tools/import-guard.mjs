import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const SKIP = new Set(["ai-worker.js", "worker.js"]);

function listRuntimeJs(baseDir) {
  const out = [];
  for (const name of readdirSync(baseDir)) {
    const path = join(baseDir, name);
    if (statSync(path).isDirectory()) {
      out.push(...listRuntimeJs(path));
      continue;
    }
    if (!name.endsWith(".js")) continue;
    if (name.endsWith(".test.js")) continue;
    if (SKIP.has(name)) continue;
    out.push(path);
  }
  return out;
}

function stripQuery(specifier) {
  const i = specifier.indexOf("?");
  return i === -1 ? specifier : specifier.slice(0, i);
}

function resolveSpec(fromFile, specifier) {
  const clean = stripQuery(specifier);
  if (clean.startsWith("http://") || clean.startsWith("https://")) return null;
  const base = dirname(fromFile);
  const target = resolve(base, clean);
  try {
    if (statSync(target).isFile()) return target;
  } catch {
    /* missing */
  }
  return null;
}

const NAMED_IMPORT = /import\s*\{([^}]+)\}\s*from\s*["']([^"']+)["']/g;
const NAMED_EXPORT = /export\s+(?:async\s+)?function\s+(\w+)/g;
const CONST_EXPORT = /export\s+const\s+(\w+)/g;
const CLASS_EXPORT = /export\s+class\s+(\w+)/g;
const EXPORT_LIST = /export\s*\{([^}]+)\}/g;
const REEXPORT = /export\s*\{([^}]+)\}\s*from\s*["']([^"']+)["']/g;

function parseExportList(block) {
  const names = new Set();
  for (const part of block.split(",")) {
    const token = part.trim();
    if (!token) continue;
    const m = token.match(/^(\w+)(?:\s+as\s+(\w+))?$/);
    if (!m) continue;
    names.add(m[2] || m[1]);
  }
  return names;
}

function collectExports(filePath, stack = new Set()) {
  if (!filePath || stack.has(filePath)) return new Set();
  stack.add(filePath);
  const text = readFileSync(filePath, "utf8");
  const names = new Set();
  for (const re of [NAMED_EXPORT, CONST_EXPORT, CLASS_EXPORT]) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) names.add(m[1]);
  }
  EXPORT_LIST.lastIndex = 0;
  for (const m of text.matchAll(EXPORT_LIST)) {
    if (/^\s*export\s*\{[^}]+\}\s*from/m.test(m[0])) continue;
    for (const n of parseExportList(m[1])) names.add(n);
  }
  REEXPORT.lastIndex = 0;
  for (const m of text.matchAll(REEXPORT)) {
    const from = resolveSpec(filePath, m[2]);
    if (from) {
      const forwarded = parseExportList(m[1]);
      const targetExports = collectExports(from, stack);
      for (const name of forwarded) {
        if (targetExports.has(name)) names.add(name);
      }
    }
  }
  return names;
}

function parseNamedImports(block) {
  const names = [];
  for (const part of block.split(",")) {
    const token = part.trim();
    if (!token) continue;
    const m = token.match(/^(\w+)(?:\s+as\s+(\w+))?$/);
    if (!m) continue;
    names.push({ imported: m[1], local: m[2] || m[1] });
  }
  return names;
}

/** @returns {string[]} */
export function scanSourceRoots(roots) {
  const importErrors = [];
  const files = roots.flatMap((dir) => listRuntimeJs(join(root, dir)));
  for (const filePath of files) {
    const text = readFileSync(filePath, "utf8");
    const rel = filePath.slice(root.length + 1);
    NAMED_IMPORT.lastIndex = 0;
    for (const m of text.matchAll(NAMED_IMPORT)) {
      const target = resolveSpec(filePath, m[2]);
      if (!target) continue;
      const exports = collectExports(target);
      for (const { imported } of parseNamedImports(m[1])) {
        if (!exports.has(imported)) {
          importErrors.push(`${rel}: import { ${imported} } from "${stripQuery(m[2])}" — "${imported}" is not exported`);
        }
      }
    }
  }
  return importErrors;
}

/** Cross-module helpers used by prepareModel / warmUp / commentOnAnswer must be imported. */
export const AI_CROSS_REFERENCES = [
  { file: "js/ai-engine.js", callee: "ensureLoaded", from: "engine-session" },
  { file: "js/ai-engine.js", callee: "generateAfterLoad", from: "engine-session" },
  { file: "js/ai-engine.js", callee: "completeWithFormat", from: "ai-comment" },
  { file: "js/ai.js", callee: "generateRaw", from: "ai-engine" },
  { file: "js/ai.js", callee: "buildComment", from: "ai-comment" },
];

export function missingCalleeImports() {
  const errors = [];
  for (const { file, callee, from } of AI_CROSS_REFERENCES) {
    const text = readFileSync(join(root, file), "utf8");
  const pattern = new RegExp(`\\b${callee}\\s*\\(`);
    if (!pattern.test(text)) continue;
    const importLine = new RegExp(
      `import\\s*\\{[^}]*\\b${callee}\\b[^}]*\\}\\s*from\\s*["'][^"']*${from}[^"']*["']`,
    );
    if (!importLine.test(text)) {
      errors.push(`${file}: uses ${callee}() but does not import it from a ${from} module`);
    }
  }
  return errors;
}