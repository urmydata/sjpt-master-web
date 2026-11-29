# SJPT Master Web

Static site for a serverless Japanese speaking-test practice app. The root page lists the 96-question bank. `lab/` is a phone-and-desktop experiment that checks whether an in-browser model can comment on a learner's Japanese with no server and no API key.

After this is merged to `main`, GitHub Actions publishes the site to:

- https://urmydata.github.io/sjpt-master-web/
- Lab: https://urmydata.github.io/sjpt-master-web/lab/

Pages is already set to deploy from GitHub Actions. Paths in the pages are relative, so the same files also open from a local static server.

## App

The root page is vanilla ES modules with no build step. `docs/CONTRACTS.md` is the interface for the practice flow, the rules-only grader, and the screens. `node --test` runs the lab tests, the content pipeline, and the module stubs.

`tools/build-content.mjs` reads `content/source/question-bank.md` and writes `data/questions.json`. `tools/validate-content.mjs` checks that file. CI fails if the committed JSON drifts from the generator.

```bash
node tools/build-content.mjs
node --test
```

Serve the repo root (`python3 -m http.server`) and open the site. The footer shows the build id (`dev` locally, the commit on Pages) and links to `lab/`.

## Lab

`lab/index.html` is plain HTML, CSS, and JS (CDN ESM, no build).

- Capability check: WebGPU adapter, `navigator.deviceMemory` when the browser exposes it, user agent, and Chrome's built-in Prompt API (`LanguageModel.availability`, including a Japanese-in / Korean-out probe). The Prompt API is not called to download Gemini Nano.
- On-device feedback via [@mlc-ai/web-llm 0.2.89](https://www.npmjs.com/package/@mlc-ai/web-llm). Weights stay in the browser Cache API, so a second visit should not download them again.
- A kuromoji baseline ([@patdx/kuromoji 1.0.4](https://github.com/patdx/kuromoji.js/) with the uncompressed dictionary from `@aiktb/kuromoji@1.0.2`) is the source of truth for spans: politeness mixing, missing or swapped particles (`を`/`に`), `いる` on inanimate nouns (`予定います` → `予定があります`), broken `ます` conjugation, fillers, and a few unnatural loanwords. Suggested fixes are concrete where the rule can name one.
- Eight SJPT-style refusals of a party invitation: missing particle, `を`/`に`, `に`/`を`, broken conjugation, mixed polite/casual speech, plain speech only, unnatural wording, and one natural answer. Speech recognition (`ja-JP`) is used when the browser has it.
- The rule check writes the Korean explanation. The model only returns one polite Japanese rewrite and a 1–5 score. WebLLM 0.2.89 is first asked for `json_object` with the schema passed as a JSON string (`rewrite` and `score` only). If grammar setup fails, the same prompt is sent again with no `response_format`. A rewrite is kept only when it is Japanese, at least about 60% as long as the answer, and no longer contains a rule span. Otherwise the page uses the rule fixes. An empty fix deletes that span. `ごめんね` becomes `すみません`. A clean answer scores at least 4; any finding caps the score at 3.
- Copy results puts device info, the build id, timings (prompt tokens, prefill tokens/sec, decode tokens/sec), the merged feedback, and any quality warning on the clipboard. The last baseline and LLM run are kept in sessionStorage, so a reload still copies them.
- A build id is stamped at deploy time onto `app.js`, `worker.js`, and the local modules. Samsung Internet is labeled separately from Chrome. "새 버전 불러오기" drops page caches and service workers, then reloads with a new query string. It does not delete WebLLM weight caches. "받은 모델 삭제" does, after a confirm.
- The default model is **Qwen3.5 2B**: `Qwen3.5-2B-q4f16_1-MLC` when shader-f16 is present, and `Qwen3.5-2B-q4f32_1-MLC` otherwise. Both ids are in WebLLM 0.2.89, and that config already sets stop tokens 248046 and 248044. The lab turns thinking off with `enable_thinking: false` and strips any `<think>` block. Qwen2.5 1.5B is held out of the selector (`HELD_MODELS`). Gemma 3 1B and Gemma 4 are not listed. A size note uses `deviceMemory` and the model tier. `maxBufferSize` is one buffer's limit, not total VRAM.

On a phone, the desktop-tier options are visible but disabled so a thumb cannot start a multi-gigabyte download. On a wide screen the page is two columns; on a phone the actions stay in a bottom bar.

### Models

Sizes are Hugging Face repo totals measured 2026-11-29, plus about 6MB of WASM. VRAM is WebLLM's figure at a 4096-token context. Phones request a 2048 context. Qwen3 runs with `enable_thinking: false`.

| Model | Download | VRAM | Where |
| --- | --- | --- | --- |
| Qwen3.5-2B-q4f16_1-MLC | ~1.0GB | ~2.2GB | Default when shader-f16 is present. Thinking off |
| Qwen3.5-2B-q4f32_1-MLC | ~1.1GB | ~2.6GB | Default when shader-f16 is missing |
| Qwen3-0.6B-q4f16_1-MLC | ~350MB | ~1.4GB | S24, tight |
| gemma-2-2b-jpn-it-q4f16_1-MLC | ~1.5GB | ~1.9GB | Flagship or PC, needs shader-f16 |
| Qwen3-1.7B-q4f16_1-MLC | ~1.0GB | ~2.0GB | Desktop |
| Qwen2.5-3B-Instruct-q4f16_1-MLC | ~1.8GB | ~2.5GB | Desktop recommendation when shader-f16 is missing |
| Qwen2.5-7B-Instruct-q4f16_1-MLC | ~4.3GB | ~5.1GB | High-end desktop only |

## Limits

- Chrome's Prompt API does not run on Android, iOS, Firefox, or Safari. It needs desktop Chrome, and the on-device model service has to be installed. `unavailable` means the API exists but the model cannot run here.
- `navigator.deviceMemory` is missing in Firefox and Safari. Chrome reports a rounded bucket (historically capped at 8; Chrome 157 on this desktop reported 16). Do not use it to tell an 8GB phone from a larger PC. Pick the model from the label.
- Chrome's Prompt API languages, per the October 2026 docs and a Chrome 157 console warning, are English, Japanese, Spanish, German, and French. Korean output is rejected, so Gemini Nano is not a path for the Korean feedback this lab asks WebLLM to write. The page only reports availability and does not download the model.
- Android Chrome on an S24-class phone can lose the WebGPU device on a 2B model. Close other tabs first. The download needs Wi-Fi; the page asks before it.
- iPhone and iPad Safari kill tabs at a lower memory watermark than Android Chrome, even when WebGPU exists. Qwen3.5 2B and Gemma 2 2B may not survive. Speech recognition there is limited or absent. There is no Prompt API.
- Firefox often has no usable WebGPU. The page still runs the kuromoji checks.
- The rule baseline misses a lot (tense, most conjugation errors, word choice outside a short denylist) and can false-positive. Those spans are what the page explains. The model only rewrites the sentence.
- Small models often rewrite in English, keep the broken span, or return only a short fragment. The page drops those and shows the rule fix, labeled 규칙 수정. A rewrite it keeps is labeled AI 다듬기. The lab is for speed and whether that rewrite is usable, not for production scoring.
- Cache API storage can be evicted under pressure or in private mode. The page asks for persistent storage when a download starts; the browser may refuse.

## Disclaimer

This is an unofficial, free, non-commercial learning app, open to anyone. There are no ads and no payments. It is not affiliated with, endorsed by, or sponsored by the organizers of the SJPT (Spoken Japanese Proficiency Test). "SJPT" is a trademark of its respective owner. Questions, expressions, and model answers in this repository are original practice material, not actual exam questions.

## License

- Code is licensed under the [MIT License](LICENSE). Copyright (c) 2026 Jangryul Kim (urmydata).
- Practice content (the question bank, expressions, model answers, and images) is licensed under [CC BY 4.0](CONTENT-LICENSE.md).
- Third-party libraries and models keep their own licenses. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
