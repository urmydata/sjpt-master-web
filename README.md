# SJPT Master Web

Static site for a serverless Japanese speaking-test practice app. The app itself is not here yet. What is here is a phone-and-desktop lab that checks whether an in-browser model can comment on a learner's Japanese with no server and no API key.

After this is merged to `main`, GitHub Actions publishes the site to:

- https://urmydata.github.io/sjpt-master-web/
- Lab: https://urmydata.github.io/sjpt-master-web/lab/

Pages is already set to deploy from GitHub Actions. Paths in the pages are relative, so the same files also open from a local static server.

## Lab

`lab/index.html` is plain HTML, CSS, and JS (CDN ESM, no build).

- Capability check: WebGPU adapter, `navigator.deviceMemory` when the browser exposes it, user agent, and Chrome's built-in Prompt API (`LanguageModel.availability`, including a Japanese-in / Korean-out probe). The Prompt API is not called to download Gemini Nano.
- On-device feedback via [@mlc-ai/web-llm 0.2.89](https://www.npmjs.com/package/@mlc-ai/web-llm). Weights stay in the browser Cache API, so a second visit should not download them again.
- A kuromoji baseline ([@patdx/kuromoji 1.0.4](https://github.com/patdx/kuromoji.js/) with the uncompressed dictionary from `@aiktb/kuromoji@1.0.2`) is the source of truth for spans: politeness mixing, missing or swapped particles (`を`/`に`), `いる` on inanimate nouns (`予定います` → `予定があります`), broken `ます` conjugation, fillers, and a few unnatural loanwords. Suggested fixes are concrete where the rule can name one.
- Eight SJPT-style refusals of a party invitation: missing particle, `を`/`に`, `に`/`を`, broken conjugation, mixed polite/casual speech, plain speech only, unnatural wording, and one natural answer. Speech recognition (`ja-JP`) is used when the browser has it.
- The model receives the answer, the task, and those rule findings. It only returns a Korean sentence per finding, one polite rewrite, optional Korean notes, and a 1–5 score. It is not asked to invent spans. WebLLM 0.2.89 is first asked for `json_object` with the schema passed as a JSON string. If grammar setup fails (including `Cannot pass non-string to std::string` from a missing schema), the same prompt is sent again with no `response_format` and the text is parsed. The schema for that request limits explanation ids to the rule ids. Code then matches ids by exact text, prefix, or order, drops note spans that are not in the answer and notes that repeat the task, falls back to the Korean rule sentence when an explanation is not Korean, and replaces a rewrite that is not Japanese (or that copies the input) with the rule fixes. An empty rule fix deletes that span, so fillers come out. A grammar finding caps the naturalness score at 3. Copied results include the rule findings, the LLM fields, those validation flags, timings, `outputPath`, and `jsonModeError`.
- Copy results puts device info, the build id, timings (prompt tokens, prefill tokens/sec, decode tokens/sec), the merged feedback, and any quality warning on the clipboard. The last baseline and LLM run are kept in sessionStorage, so a reload still copies them.
- A build id is stamped at deploy time onto `app.js`, `worker.js`, and the local modules. Samsung Internet is labeled separately from Chrome. "새 버전 불러오기" drops page caches and service workers, then reloads with a new query string. It does not delete WebLLM weight caches. "받은 모델 삭제" does, after a confirm.
- Gemma 3 1B (`gemma3-1b-it-q4f16_1-MLC`, about 600MB, 0.7GB VRAM) is an S24-class option. Gemma 4 E2B is `gemma-4-E2B-it-q4f16_1-MLC` when shader-f16 is present and `gemma-4-E2B-it-q4f32_1-MLC` otherwise (about 2.8GB download, 3.4GB or 3.9GB VRAM). A size note uses `deviceMemory` and the model tier. `maxBufferSize` is one buffer's limit, not the model's total VRAM, so the page does not compare the two. The download is still allowed.

The model selector defaults to **Qwen2.5 0.5B Instruct**, the size meant to run on a Galaxy S24 (8GB) in Chrome. Larger models are labeled for flagship phones or desktops. On a phone, the desktop-tier options are visible but disabled so a thumb cannot start a multi-gigabyte download. On a wide screen the page is two columns; on a phone the actions stay in a bottom bar.

### Models

Sizes are Hugging Face repo totals measured 2026-11-29, plus about 6MB of WASM. VRAM is WebLLM's figure at a 4096-token context. Phones request a 2048 context. Qwen3 runs with `enable_thinking: false`.

| Model | Download | VRAM | Where |
| --- | --- | --- | --- |
| Qwen2.5-0.5B-Instruct-q4f16_1-MLC | ~290MB | ~0.9GB | S24 default |
| gemma3-1b-it-q4f16_1-MLC | ~600MB | ~0.7GB | S24, lighter runtime |
| Qwen3-0.6B-q4f16_1-MLC | ~350MB | ~1.4GB | S24, tight |
| Qwen2.5-1.5B-Instruct-q4f16_1-MLC | ~880MB | ~1.6GB | Flagship phone or PC |
| gemma-2-2b-jpn-it-q4f16_1-MLC | ~1.5GB | ~1.9GB | Flagship or PC, needs shader-f16 |
| gemma-4-E2B-it-q4f16_1-MLC | ~2.8GB | ~3.4GB | S26 Ultra or PC, needs shader-f16. Warns from deviceMemory, still allowed |
| gemma-4-E2B-it-q4f32_1-MLC | ~2.8GB | ~3.9GB | Same download, for GPUs without shader-f16 |
| Qwen3-1.7B-q4f16_1-MLC | ~1.0GB | ~2.0GB | Desktop |
| Qwen2.5-3B-Instruct-q4f16_1-MLC | ~1.8GB | ~2.5GB | Desktop recommendation when shader-f16 is missing |
| Qwen2.5-7B-Instruct-q4f16_1-MLC | ~4.3GB | ~5.1GB | High-end desktop only |

## Limits

- Chrome's Prompt API does not run on Android, iOS, Firefox, or Safari. It needs desktop Chrome, and the on-device model service has to be installed. `unavailable` means the API exists but the model cannot run here.
- `navigator.deviceMemory` is missing in Firefox and Safari. Chrome reports a rounded bucket (historically capped at 8; Chrome 157 on this desktop reported 16). Do not use it to tell an 8GB phone from a larger PC. Pick the model from the label.
- Chrome's Prompt API languages, per the October 2026 docs and a Chrome 157 console warning, are English, Japanese, Spanish, German, and French. Korean output is rejected, so Gemini Nano is not a path for the Korean feedback this lab asks WebLLM to write. The page only reports availability and does not download the model.
- Android Chrome on an S24-class phone can lose the WebGPU device on models much above 0.5B. Close other tabs first. A 1.5GB+ download needs Wi-Fi; the page asks before those downloads.
- iPhone and iPad Safari kill tabs at a lower memory watermark than Android Chrome, even when WebGPU exists. 0.5B may survive; 1.5B and Gemma 2 2B often will not. Speech recognition there is limited or absent. There is no Prompt API.
- Firefox often has no usable WebGPU. The page still runs the kuromoji checks.
- The rule baseline misses a lot (tense, most conjugation errors, word choice outside a short denylist) and can false-positive. Those spans are still what the page shows. The model explains them in Korean and rewrites the sentence; it does not add spans.
- Small models often write the explanation in Japanese, return ids like `1` or `f1 iru`, or rewrite in English. The page matches those ids, shows the Korean rule sentence when the model explanation is dropped, and keeps a Japanese rule rewrite. The lab is for speed and "is the Korean explanation useful", not for production scoring.
- Cache API storage can be evicted under pressure or in private mode. The page asks for persistent storage when a download starts; the browser may refuse.
