# Content source (M0)

- `question-bank.md` — Markdown export of the owner's Google Doc
  **"SJPT 문제 은행 (초급·중급·상급 파트별 실전 문항집)"**, Doc id `1A8bbeB9SZUys0U6okltwNg1DgmFpIA4FVtuUm1yYiug`.
  60 questions: Part 1 ×14, Part 2 ×10, Part 3 ×14, Part 4 ×8, Part 5 ×6, Part 6 ×8.
  The Google Doc is the source of truth; edit content there, not here.
- `../../assets/img/Q2-01.webp … Q2-10.webp, Q5-01.webp … Q5-06.webp` — Part 2 / Part 5 visuals,
  converted from the PNG originals in Drive folder "SJPT 문제 은행 시각 자료 (Part 2 & Part 5)"
  (id `1IOutP77tT0ipyZ15r9Uwkzs2Dgiv2HBL`). Originals stay in Drive only.

## Level field
Each question has an editable level: Parts 1–3 in the `난이도 / 카테고리: <level> / <category>` line,
Parts 4–6 as a `(초급|중급|상급)` suffix on the `## Qx-yy.` heading. Part 5 is `중급` by default.

## Re-export
1. Export the Doc as .docx (Drive → File → Download → Microsoft Word, or the Drive API export).
2. Convert to Markdown and strip anchors/escapes:
   ```python
   import mammoth, re
   md = mammoth.convert_to_markdown(open('bank.docx','rb')).value
   md = re.sub(r'<a id="[^"]*"></a>', '', md)
   md = re.sub(r'\\([\\`*_{}\[\]()#+\-.!~|>])', r'\1', md)
   open('content/source/question-bank.md','w').write(md)
   ```
3. Images: download the PNGs from the Drive folder, map file → question id
   (`2-N.png`/`Q2-01_*.png` → `Q2-0N`, `5-N.png`/`Q5-01_*.png` → `Q5-0N`), then
   resize to max 1600 px (long side), RGB, WebP quality 80 (Pillow `method=6`) into `assets/img/Q{part}-{nn}.webp`.
4. Validate: no Hangul or Latin letters in Japanese question/model-answer text
   (allowed acronyms: IT, SNS, AI, QR, SJPT); every Part 2/5 question has an image.

`data/questions.json` is generated from these files:

```bash
node tools/build-content.mjs
node tools/validate-content.mjs
```

CI checks that the committed JSON matches the generator.
