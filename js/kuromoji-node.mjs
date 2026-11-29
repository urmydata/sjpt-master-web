/**
 * Node-only kuromoji loader for tests. Same dictionary and builder as grader-tokenize.js / lab/app.js.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";

let tokenizerPromise = null;

export async function warmNodeTokenizer() {
  if (tokenizerPromise) return tokenizerPromise;
  tokenizerPromise = (async () => {
    let TokenizerBuilder;
    let dictDir;
    try {
      const pkg = await import("@patdx/kuromoji");
      TokenizerBuilder = pkg.TokenizerBuilder;
      const require = createRequire(import.meta.url);
      dictDir = path.join(path.dirname(require.resolve("@aiktb/kuromoji/package.json")), "dict");
    } catch {
      return null;
    }
    const builder = new TokenizerBuilder({
      loader: {
        async loadArrayBuffer(url) {
          const name = path.basename(String(url).replace(/\.gz$/, ""));
          return readFileSync(path.join(dictDir, name)).buffer;
        },
      },
    });
    return builder.build();
  })();
  return tokenizerPromise;
}