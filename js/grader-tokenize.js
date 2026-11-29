/**
 * Kuromoji loader, same dictionary and builder options as lab/app.js.
 * Agent B owns this file. gradeAnswer stays synchronous: call warmTokenizer
 * during prep, or pass attempt.tokens. Until then the stem and paraphrase
 * rules in grader-match.js score the answer.
 */

const DICT_URL = "https://cdn.jsdelivr.net/npm/@aiktb/kuromoji@1.0.2/dict/";
const KUROMOJI_URL = "https://esm.sh/@patdx/kuromoji@1.0.4";

const TOKENIZER_KEY = "__sjptKuromojiTokenizer";

function readTokenizer() {
  return globalThis[TOKENIZER_KEY] ?? null;
}

function writeTokenizer(next) {
  if (next) globalThis[TOKENIZER_KEY] = next;
  else delete globalThis[TOKENIZER_KEY];
  return next || null;
}

let tokenizerPromise = null;

export function peekTokenizer() {
  return readTokenizer();
}

export function setTokenizer(next) {
  return writeTokenizer(next || null);
}

export async function warmTokenizer() {
  const existing = readTokenizer();
  if (existing) return existing;
  if (!tokenizerPromise) {
    tokenizerPromise = import(KUROMOJI_URL)
      .then(async (kuromoji) => {
        const builder = new kuromoji.TokenizerBuilder({
          loader: {
            async loadArrayBuffer(url) {
              const name = String(url).replace(/\.gz$/, "");
              const response = await fetch(DICT_URL + name);
              if (!response.ok) throw new Error(`사전 ${name} (${response.status})`);
              return response.arrayBuffer();
            },
          },
        });
        const built = await builder.build();
        writeTokenizer(built);
        return built;
      })
      .catch((error) => {
        tokenizerPromise = null;
        throw error;
      });
  }
  return tokenizerPromise;
}
