# Third-Party Notices

This project loads the components below at runtime from public CDNs or Hugging Face, or uses them in local Node tests. They are not licensed under this repository's MIT or CC BY 4.0 terms. License texts were checked against the published package or model files cited here, not inferred from memory.

No web fonts are shipped or loaded; the UI uses the visitor's system font stack.

## Runtime libraries

### @mlc-ai/web-llm 0.2.89

- Use: In-browser LLM runtime for optional AI comments on the practice app and the `lab/` experiment.
- Loaded from: <https://esm.sh/@mlc-ai/web-llm@0.2.89>
- Copyright holder: MLC team, as published at <https://github.com/mlc-ai/web-llm> (the v0.2.89 `LICENSE` file has no separate copyright line).
- License: Apache License 2.0
- License text: <https://github.com/mlc-ai/web-llm/blob/v0.2.89/LICENSE>
- SPDX / npm field: Apache-2.0, verified with `npm view @mlc-ai/web-llm@0.2.89 license` and the GitHub `LICENSE` file.

WebLLM also downloads matching WebAssembly model libraries when a model is prepared. This repository's model notes refer to those artifacts as coming from `binary-mlc-llm-libs` alongside the Hugging Face MLC model builds. A separate public license file for that WASM bundle could not be retrieved (the Hugging Face API returned unauthorized), so it is not given a guessed license here. Treat it as part of the WebLLM / MLC distribution and follow the license that accompanies the downloaded files.

### @patdx/kuromoji 1.0.4

- Use: Japanese tokenizer in the browser (grader, expressions furigana pipeline, `lab/` rule baseline) and in Node tests.
- Loaded from: <https://esm.sh/@patdx/kuromoji@1.0.4> (browser) or the npm package (devDependency, Node tests).
- Copyright holder / author: Takuya Asano (package `author` field). This package is a fork of [kuromoji.js](https://github.com/takuyaa/kuromoji.js) (Apache-2.0, author Takuya Asano) published at <https://github.com/patdx/kuromoji.js>.
- License: Apache License 2.0
- License text (installed package): `node_modules/@patdx/kuromoji/LICENSE-2.0.txt`
- Upstream license: <https://github.com/patdx/kuromoji.js> (Apache-2.0, also `npm view @patdx/kuromoji@1.0.4 license`)

### @aiktb/kuromoji 1.0.2 (dictionary files)

- Use: Uncompressed MeCab IPA dictionary files (`dict/`) used by the tokenizer above.
- Loaded from: <https://cdn.jsdelivr.net/npm/@aiktb/kuromoji@1.0.2/dict/> (browser) or the npm package (devDependency, Node tests).
- Copyright holder / author: aiktb for the fork; original tokenizer by Takuya Asano. Published at <https://github.com/aiktb/kuromoji.js>.
- License (package): Apache License 2.0
- License text (installed package): `node_modules/@aiktb/kuromoji/LICENSE-2.0.txt`
- SPDX / npm field: Apache-2.0, verified with `npm view @aiktb/kuromoji@1.0.2 license`

The dictionary data itself is also subject to the mecab-ipadic notice shipped in that package (see below).

### mecab-ipadic-2.7.0-20070801

- Use: Dictionary data distributed with `@aiktb/kuromoji` and loaded at runtime for tokenization.
- Source notice: `node_modules/@aiktb/kuromoji/NOTICE.md`, which states that the software includes data from mecab-ipadic-2.7.0-20070801.
- Copyright: Copyright 2000, 2001, 2002, 2003 Nara Institute of Science and Technology (NAIST). All Rights Reserved. A large portion of the dictionary entries originate from ICOT Free Software.
- License: The NAIST / ICOT terms reproduced in that `NOTICE.md` (use, reproduction, and distribution permitted if the copyright notice and disclaimer paragraphs are included; provided without warranty). This is not Apache-2.0.

## Models loaded in the browser

Weights stay in the browser Cache API after the visitor opts in to a download. The practice app's default AI comment model is Qwen3.5-2B (either the f16 or f32 MLC build). The `lab/` page can also load the other models listed here. Quantized MLC builds are published under `mlc-ai/*-MLC` on Hugging Face; where those repos did not expose a license field, the license below is taken from the corresponding base model card and `LICENSE` file.

### Qwen3.5-2B (default)

- IDs: `Qwen3.5-2B-q4f16_1-MLC`, `Qwen3.5-2B-q4f32_1-MLC`
- Base model: [Qwen/Qwen3.5-2B](https://huggingface.co/Qwen/Qwen3.5-2B)
- Copyright holder: Alibaba Cloud (copyright line in the base model `LICENSE`: "Copyright 2026 Alibaba Cloud")
- License: Apache License 2.0
- License text: <https://huggingface.co/Qwen/Qwen3.5-2B/blob/main/LICENSE>
- Model card: `license: apache-2.0`

### Qwen3-0.6B and Qwen3-1.7B (`lab/` selector)

- IDs: `Qwen3-0.6B-q4f16_1-MLC`, `Qwen3-1.7B-q4f16_1-MLC`
- Base models: [Qwen/Qwen3-0.6B](https://huggingface.co/Qwen/Qwen3-0.6B), [Qwen/Qwen3-1.7B](https://huggingface.co/Qwen/Qwen3-1.7B)
- Copyright holder: Alibaba Cloud (copyright line in the Qwen3-0.6B `LICENSE`: "Copyright 2024 Alibaba Cloud")
- License: Apache License 2.0
- License text: <https://huggingface.co/Qwen/Qwen3-0.6B/blob/main/LICENSE>, <https://huggingface.co/Qwen/Qwen3-1.7B/blob/main/LICENSE>
- Model cards: `license: apache-2.0`

### Qwen2.5-7B-Instruct (`lab/` selector)

- ID: `Qwen2.5-7B-Instruct-q4f16_1-MLC`
- Base model: [Qwen/Qwen2.5-7B-Instruct](https://huggingface.co/Qwen/Qwen2.5-7B-Instruct)
- Copyright holder: Alibaba Cloud (copyright line in the `LICENSE`: "Copyright 2024 Alibaba Cloud")
- License: Apache License 2.0
- License text: <https://huggingface.co/Qwen/Qwen2.5-7B-Instruct/blob/main/LICENSE>
- Model card: `license: apache-2.0`

### Qwen2.5-1.5B-Instruct (held out of the selector)

- ID: `Qwen2.5-1.5B-Instruct-q4f16_1-MLC` (present in source as a held model; not shown in the lab selector)
- Base model: [Qwen/Qwen2.5-1.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct)
- Copyright holder: Alibaba Cloud
- License: Apache License 2.0
- License text: <https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct/blob/main/LICENSE>
- Model card: `license: apache-2.0`

### Qwen2.5-3B-Instruct (`lab/` selector)

- ID: `Qwen2.5-3B-Instruct-q4f16_1-MLC`
- Base model: [Qwen/Qwen2.5-3B-Instruct](https://huggingface.co/Qwen/Qwen2.5-3B-Instruct)
- Copyright holder: Alibaba Cloud
- License: Qwen Research License Agreement (not Apache-2.0)
- License text: <https://huggingface.co/Qwen/Qwen2.5-3B-Instruct/blob/main/LICENSE>
- Model card: `license: other`, `license_name: qwen-research`

This agreement grants use, reproduction, distribution, and modification **for non-commercial purposes only**. Commercial use requires a separate license from Alibaba Cloud. This app is a free, non-commercial learning app (open to anyone, with no ads and no payments), which is why this lab option is permitted. Required attribution from that license:

> Qwen is licensed under the Qwen RESEARCH LICENSE AGREEMENT, Copyright (c) Alibaba Cloud. All Rights Reserved.

### Gemma 2 2B JPN (`lab/` selector)

- ID: `gemma-2-2b-jpn-it-q4f16_1-MLC`
- Base model: [google/gemma-2-2b-jpn-it](https://huggingface.co/google/gemma-2-2b-jpn-it)
- Copyright holder: Google LLC / Google DeepMind (Gemma Terms of Use, last modified 1 April 2026; page footer "Copyright © 2026 Google DeepMind"). The appendix of those terms lists Gemma 2 JPN.
- License: Gemma Terms of Use (Hugging Face identifier: `gemma`), not Apache-2.0
- License text: <https://ai.google.dev/gemma/terms>
- Related policy: Gemma Prohibited Use Policy, linked from those terms

Distribution of Gemma or model derivatives must follow Section 3 of the terms, including passing the agreement and use restrictions to subsequent users. Google claims no rights in outputs you generate using Gemma. Do not use Google's trademarks under those terms except as the terms allow.

## CDNs

esm.sh and jsDelivr are used only as hosts for the packages above. They are not additional licensed components distributed by this repository.
