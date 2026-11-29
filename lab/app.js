import { analyzeJapanese, FINDING_LABELS, applyRuleFixes, parseFeedback, stripEmptyThink } from "./analyze.js?v=__BUILD_SHA__";
import { BUILD_SHA, BUILD_TIME, buildLabel } from "./build.js?v=__BUILD_SHA__";
import { describeBrowser, isModelWeightCache } from "./browser.js?v=__BUILD_SHA__";
import {
  SYSTEM_PROMPT,
  TASK,
  jsonObjectFormat,
  polishMaxTokens,
  runJsonThenPlain,
  userPrompt,
  validateHybrid,
} from "./llm-output.js?v=__BUILD_SHA__";
import {
  HELD_MODELS,
  MODELS,
  defaultModelId,
  WEBLLM_URL,
  formatSizeMB,
  isDesktopTier,
  limitNotes,
  modelById,
  recommendedModelId,
  shouldConfirmDownload,
  tierLabel,
} from "./models.js?v=__BUILD_SHA__";
import { ensureLoaded, isModelNotLoadedError } from "./engine-session.js?v=__BUILD_SHA__";
import { REPORT_KEY, parseStoredReport, serializeReport } from "./report-store.js?v=__BUILD_SHA__";

const DICT_URL = "https://cdn.jsdelivr.net/npm/@aiktb/kuromoji@1.0.2/dict/";

const PRESETS = [
  {
    id: "particle",
    label: "조사 빠짐",
    hint: "심어 둔 오류: 「予定います」(조사 없음, 사물에 いる).",
    text: "すみません、週末は予定いますので、パーティーに行けません。",
  },
  {
    id: "conjugation",
    label: "활용 오류",
    hint: "심어 둔 오류: 「行きますない」「参加しますた」처럼 ます 활용이 깨져 있습니다.",
    text: "すみません、その日は行きますないので、パーティーに参加しますた。",
  },
  {
    id: "mixed",
    label: "경어 혼용",
    hint: "심어 둔 오류: 필러 えーと, 보통체 だ/ごめん, 정중체 行けません.",
    text: "えーと、その日はちょっと無理だ。ごめんね。でも行けません。",
  },
  {
    id: "unnatural",
    label: "어색한 어휘",
    hint: "심어 둔 오류: ビジー, アテンド처럼 영어를 그대로 옮긴 말.",
    text: "すみません、その日は私のスケジュールがビジーなので、パーティーにアテンドできません。",
  },
  {
    id: "correct",
    label: "모범 답안",
    hint: "정중하고 자연스러운 거절입니다. 규칙 검사는 지적이 없어야 합니다.",
    text: "すみません、その日は先約がありますので、うかがえません。また今度ぜひお願いします。",
  },
  {
    id: "wo-motion",
    label: "を/に",
    hint: "심어 둔 오류: 이동 동사 앞에 を. 「パーティーを行けません」→「パーティーに行けません」.",
    text: "すみません、週末のパーティーを行けません。先約があります。",
  },
  {
    id: "ni-object",
    label: "に/を",
    hint: "심어 둔 오류: 見る 앞에 に. 「映画に見ません」→「映画を見ません」.",
    text: "すみません、その映画に見ません。予定がありますので。",
  },
  {
    id: "plain-only",
    label: "반말",
    hint: "심어 둔 오류: 정중체가 없는 반말. ごめん, 無理だ.",
    text: "ごめん、その日は無理だ。",
  },
];

const $ = (id) => document.getElementById(id);

const els = {
  capStatus: $("cap-status"),
  capWebgpu: $("cap-webgpu"),
  capMemory: $("cap-memory"),
  capUa: $("cap-ua"),
  capPrompt: $("cap-prompt"),
  capNote: $("cap-note"),
  presets: $("presets"),
  answer: $("answer"),
  presetHint: $("preset-hint"),
  answerCount: $("answer-count"),
  mic: $("btn-mic"),
  micNote: $("mic-note"),
  cacheNote: $("cache-note"),
  modelSelect: $("model-select"),
  modelBlurb: $("model-blurb"),
  modelSizes: $("model-sizes"),
  modelWarning: $("model-warning"),
  recommend: $("btn-recommend"),
  promptPreview: $("prompt-preview"),
  baselineBtn: $("btn-baseline"),
  llmBtn: $("btn-llm"),
  copyBtn: $("btn-copy"),
  actionNote: $("action-note"),
  baselineTime: $("baseline-time"),
  baselineOut: $("baseline-out"),
  llmTime: $("llm-time"),
  llmProgress: $("llm-progress"),
  llmProgressBar: $("llm-progress-bar"),
  llmProgressText: $("llm-progress-text"),
  llmMetrics: $("llm-metrics"),
  llmOut: $("llm-out"),
  dialog: $("download-dialog"),
  dialogText: $("download-dialog-text"),
  copyStatus: $("copy-status"),
  buildStamp: $("build-stamp"),
  reloadBtn: $("btn-reload"),
  deleteModelsBtn: $("btn-delete-models"),
  dialogTitle: $("download-dialog-title"),
  dialogOk: $("dialog-ok"),
};

const env = {
  ua: navigator.userAgent,
  browser: describeBrowser(navigator.userAgent),
  mobile: /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent),
  ios: /iPhone|iPad|iPod/.test(navigator.userAgent),
  firefox: /Firefox\//.test(navigator.userAgent),
  safari: /Safari\//.test(navigator.userAgent) && !/Chrome|Chromium|Edg|OPR|Android|SamsungBrowser/.test(navigator.userAgent),
  deviceMemory: typeof navigator.deviceMemory === "number" ? navigator.deviceMemory : null,
  cores: navigator.hardwareConcurrency ?? null,
  webgpu: null,
  prompt: null,
  storage: null,
};

const report = {
  baseline: null,
  llm: null,
  presetId: "",
  savedAt: "",
  savedBuild: "",
};

let tokenizerPromise = null;
let tokenizerLoadMs = null;
let webllmModule = null;
let engine = null;
let worker = null;
let usingWorker = false;
let loadedModelId = null;
let busy = false;
let recognition = null;

function selectedModel() {
  return modelById(els.modelSelect.value);
}

function contextWindowFor(model) {
  if (env.mobile || model.vramMB >= 4000) return 2048;
  return 4096;
}

function renderPresets() {
  for (const preset of PRESETS) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = preset.label;
    button.dataset.id = preset.id;
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => applyPreset(preset.id));
    els.presets.append(button);
  }
}

function applyPreset(id) {
  const preset = PRESETS.find((item) => item.id === id);
  if (!preset) return;
  report.presetId = id;
  els.answer.value = preset.text;
  els.presetHint.textContent = preset.hint;
  updateAnswerMeta();
  for (const button of els.presets.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.id === id));
  }
}

function updateAnswerMeta() {
  const length = els.answer.value.trim().length;
  els.answerCount.textContent = `${els.answer.value.length} / 800`;
  const trimmed = els.answer.value.trim();
  const findings = report.baseline?.answer === trimmed ? report.baseline.findings : [];
  const repaired = applyRuleFixes(trimmed, findings);
  els.promptPreview.textContent = length
    ? `SYSTEM\n${SYSTEM_PROMPT}\n\nUSER\n${userPrompt(repaired, findings)}`
    : "답안을 입력하면 여기에 프롬프트가 나타납니다.";
}

function visibleModels() {
  const shader = Boolean(env.webgpu?.shaderF16);
  return MODELS.filter((model) => model.variant !== "qwen35" || model.shaderF16 === shader);
}

function renderModelSelect() {
  const previous = els.modelSelect.value;
  const models = visibleModels();
  const preferred = models.some((model) => model.id === previous) ? previous : defaultModelId(Boolean(env.webgpu?.shaderF16));
  const groups = [];
  for (const model of models) {
    let group = groups.find((item) => item.label === model.group);
    if (!group) {
      group = { label: model.group, models: [] };
      groups.push(group);
    }
    group.models.push(model);
  }
  els.modelSelect.replaceChildren();
  for (const group of groups) {
    const optgroup = document.createElement("optgroup");
    optgroup.label = group.label;
    for (const model of group.models) {
      const option = document.createElement("option");
      option.value = model.id;
      const sizeLabel = formatSizeMB(model.downloadMB + model.wasmMB).replace(/^약 /, "");
      const shortName = model.name.replace(" Instruct", "");
      option.textContent = `${tierLabel(model.tier)} · ${shortName} · ${sizeLabel}`;
      option.selected = model.id === preferred;
      option.disabled = env.mobile && isDesktopTier(model.tier);
      option.title = model.blurb;
      optgroup.append(option);
    }
    els.modelSelect.append(optgroup);
  }
}

function updateModelPanel() {
  const model = selectedModel();
  const blockedDesktop = env.mobile && isDesktopTier(model.tier);
  const missingShader = model.shaderF16 && env.webgpu && !env.webgpu.shaderF16;
  els.modelBlurb.textContent = model.blurb;
  els.modelSizes.replaceChildren();
  const lines = [
    `받는 크기 ${formatSizeMB(model.downloadMB)} (가중치·토크나이저) + WASM ${formatSizeMB(model.wasmMB)}`,
    `WebLLM 예상 GPU 메모리 ${formatSizeMB(model.vramMB)} (컨텍스트 4096 기준). 이 페이지는 ${contextWindowFor(model)}으로 줄입니다.`,
    "한 번 받으면 이 사이트 Cache API에 저장되어 다음 방문에서는 다시 받지 않습니다. 시크릿 창이나 저장 공간 부족 시에는 다시 받습니다.",
  ];
  for (const line of lines) {
    const item = document.createElement("li");
    item.textContent = line;
    els.modelSizes.append(item);
  }

  const overLimit = limitNotes(model, {
    maxBufferMB: env.webgpu?.maxBufferMB || 0,
    deviceMemoryGB: env.deviceMemory,
  });
  let warning = "처음 받을 때는 Wi-Fi를 쓰세요. 휴대폰 데이터로 받으면 요금과 시간이 커집니다.";
  let level = "warn";
  if (!env.webgpu?.ok) {
    warning = "이 브라우저에서는 WebGPU를 쓸 수 없어 LLM을 실행하지 않습니다. 규칙 검사는 그대로 쓸 수 있습니다.";
    level = "bad";
  } else if (missingShader) {
    warning = `이 GPU에는 shader-f16이 없어 ${model.name}을 실행할 수 없습니다. f32 또는 Qwen을 고르세요.`;
    level = "bad";
  } else if (blockedDesktop) {
    warning = "이 모델은 PC용이라 휴대폰에서는 받을 수 없게 막아 두었습니다. S24·S26에서는 위의 작은 모델을 쓰세요.";
    level = "bad";
  } else if (overLimit.length) {
    warning = `${warning} ${overLimit.join(" ")} 그래도 시도할 수 있습니다.`;
    level = "warn";
  } else if (model.tier !== "s24") {
    warning = `${warning} ${tierLabel(model.tier)} 모델은 S24(8GB)에서 탭이 강제 종료될 수 있습니다.`;
    level = "warn";
  }
  els.modelWarning.hidden = false;
  els.modelWarning.textContent = warning;
  els.modelWarning.classList.toggle("bad", level === "bad");
  els.llmBtn.disabled = busy || !env.webgpu?.ok || blockedDesktop || missingShader;
  refreshCacheNote();
}

async function refreshCacheNote() {
  if (!webllmModule?.hasModelInCache) {
    els.cacheNote.textContent = webllmModule ? "캐시 API 없음" : "WebLLM 라이브러리를 불러오는 중";
    return;
  }
  try {
    const cached = await webllmModule.hasModelInCache(selectedModel().id);
    els.cacheNote.textContent = cached ? "이 모델은 캐시에 있습니다" : "이 모델은 아직 캐시에 없습니다";
  } catch (error) {
    els.cacheNote.textContent = "캐시 확인 실패";
  }
}

async function checkWebGPU() {
  if (!navigator.gpu) {
    return { ok: false, reason: "navigator.gpu 없음" };
  }
  try {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return { ok: false, reason: "GPU 어댑터 없음" };
    const infoSource = adapter.info ?? (adapter.requestAdapterInfo ? await adapter.requestAdapterInfo() : {});
    const features = [...adapter.features];
    return {
      ok: true,
      reason: "",
      vendor: infoSource.vendor || "",
      architecture: infoSource.architecture || "",
      device: infoSource.device || "",
      description: infoSource.description || "",
      features,
      shaderF16: features.includes("shader-f16"),
      maxBufferMB: Math.round((adapter.limits?.maxBufferSize ?? 0) / (1024 * 1024)),
    };
  } catch (error) {
    return { ok: false, reason: errorText(error) };
  }
}

async function availability(LanguageModel, options) {
  try {
    return { status: String(await LanguageModel.availability(options)), error: "" };
  } catch (error) {
    return { status: "오류", error: errorText(error) };
  }
}

async function checkPromptApi() {
  const result = { api: "없음", status: "", statusEn: "", statusJa: "", statusJaKo: "", error: "" };
  const LanguageModel = globalThis.LanguageModel;
  if (LanguageModel && typeof LanguageModel.availability === "function") {
    result.api = "LanguageModel";
    const plain = await availability(LanguageModel);
    result.status = plain.status;
    result.error = plain.error;
    const english = await availability(LanguageModel, {
      expectedInputs: [{ type: "text", languages: ["en"] }],
      expectedOutputs: [{ type: "text", languages: ["en"] }],
    });
    result.statusEn = english.error ? `${english.status} (${english.error})` : english.status;
    const japanese = await availability(LanguageModel, {
      expectedInputs: [{ type: "text", languages: ["ja"] }],
      expectedOutputs: [{ type: "text", languages: ["ja"] }],
    });
    result.statusJa = japanese.error ? `${japanese.status} (${japanese.error})` : japanese.status;
    const korean = await availability(LanguageModel, {
      expectedInputs: [{ type: "text", languages: ["ja"] }],
      expectedOutputs: [{ type: "text", languages: ["ko"] }],
    });
    result.statusJaKo = korean.error ? `${korean.status} (${korean.error})` : korean.status;
    return result;
  }
  const legacy = globalThis.ai?.languageModel;
  if (legacy && typeof legacy.capabilities === "function") {
    result.api = "ai.languageModel (구 API)";
    try {
      const caps = await legacy.capabilities();
      result.status = typeof caps === "string" ? caps : JSON.stringify(caps);
    } catch (error) {
      result.error = errorText(error);
    }
    return result;
  }
  return result;
}

function describeWebGPU(gpu) {
  if (!gpu.ok) return `사용할 수 없음. ${gpu.reason}`;
  const name = [gpu.vendor, gpu.architecture, gpu.description || gpu.device].filter(Boolean).join(" · ");
  return `${name || "어댑터 있음"} · shader-f16 ${gpu.shaderF16 ? "있음" : "없음"} · maxBuffer ${gpu.maxBufferMB}MB`;
}

function describePrompt(prompt) {
  if (prompt.api === "없음") {
    return "API 없음. Gemini Nano는 데스크톱 Chrome에만 있고 Android·iOS·Firefox·Safari에는 없습니다.";
  }
  const bits = [
    `${prompt.api} 기본 ${prompt.status || "상태 없음"}`,
    prompt.statusEn ? `영어 ${prompt.statusEn}` : "",
    prompt.statusJa ? `일본어 ${prompt.statusJa}` : "",
    prompt.statusJaKo ? `일본어→한국어 ${prompt.statusJaKo}` : "",
  ];
  bits.push("문서상 출력 언어는 en·ja·es·de·fr이라 한국어 피드백은 이 API로 기대하지 않습니다.");
  if (prompt.error) bits.push(prompt.error);
  return bits.filter(Boolean).join(" · ");
}

function capabilityNote() {
  const notes = [];
  if (env.browser.id === "samsung") {
    notes.push(
      "삼성 인터넷입니다. Chrome과 캐시가 따로라, 방금 배포된 화면이 아니면 새 버전 불러오기를 누르세요. deviceMemory와 UA의 Android 버전은 실제보다 낮게 나올 수 있습니다. Gemini Nano는 없습니다.",
    );
  }
  if (env.mobile) {
    notes.push("휴대폰으로 보입니다. 기본 모델은 Qwen3.5 2B입니다. 더 큰 모델은 탭이 죽을 수 있습니다.");
  } else if (env.webgpu?.ok) {
    const pick = modelById(recommendedModelId(env));
    notes.push(`PC로 보입니다. 품질 비교는 「${pick.name}」를 권합니다. 기본 선택은 Qwen3.5 2B입니다. deviceMemory는 반올림된 값이라 실제 RAM과 다를 수 있습니다.`);
  }
  if (!env.webgpu?.ok && env.browser.id === "samsung") {
    notes.push("이 삼성 인터넷에서는 WebGPU를 찾지 못했습니다. 규칙 검사는 동작합니다.");
  } else if (!env.webgpu?.ok && env.firefox) {
    notes.push("Firefox는 WebGPU가 꺼져 있거나 불완전한 경우가 많습니다. LLM은 Chrome 또는 Edge에서 시험하세요.");
  } else if (!env.webgpu?.ok && env.safari) {
    notes.push("Safari는 WebGPU 지원 여부가 버전마다 다릅니다. 없어도 규칙 검사는 동작합니다.");
  } else if (!env.webgpu?.ok) {
    notes.push("Chrome 또는 Edge 최신 버전에서 하드웨어 가속이 켜져 있는지 확인하세요.");
  }
  if (env.ios) {
    notes.push("iPhone Safari는 같은 모델도 메모리 한도 때문에 Android Chrome보다 쉽게 종료됩니다. Prompt API는 없습니다.");
  }
  return notes.join(" ");
}

async function runCapabilityCheck() {
  env.webgpu = await checkWebGPU();
  env.prompt = await checkPromptApi();
  if (navigator.storage?.estimate) {
    try {
      env.storage = await navigator.storage.estimate();
    } catch {
      env.storage = null;
    }
  }
  els.capWebgpu.textContent = describeWebGPU(env.webgpu);
  const memoryBits = [
    env.deviceMemory === null ? "deviceMemory 없음" : `deviceMemory ${env.deviceMemory}GB (반올림된 값)`,
    env.cores ? `CPU 스레드 ${env.cores}` : "",
  ];
  if (env.storage?.quota) {
    memoryBits.push(`저장 공간 여유 약 ${formatBytes((env.storage.quota || 0) - (env.storage.usage || 0))}`);
  }
  els.capMemory.textContent = memoryBits.filter(Boolean).join(" · ");
  const browserLine = env.browser.chromium
    ? `${env.browser.label} · Chromium ${env.browser.chromium}`
    : env.browser.label;
  els.capUa.textContent = `${browserLine}\n${env.ua}`;
  els.capPrompt.textContent = describePrompt(env.prompt);
  els.capNote.textContent = capabilityNote();
  els.capStatus.textContent = env.webgpu.ok ? "WebGPU 사용 가능" : "WebGPU 없음";
  renderModelSelect();
  updateModelPanel();
}

function setupMic() {
  const SpeechRec = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  if (!SpeechRec) {
    els.mic.disabled = true;
    els.micNote.textContent = "이 브라우저는 음성 인식을 제공하지 않습니다. iOS Safari는 지원이 제한적입니다.";
    return;
  }
  els.micNote.textContent = "일본어(ja-JP)로 받아씁니다. 말하면 입력칸에 들어갑니다.";
  els.mic.addEventListener("click", () => {
    if (recognition) {
      recognition.stop();
      return;
    }
    const session = new SpeechRec();
    recognition = session;
    session.lang = "ja-JP";
    session.interimResults = true;
    session.continuous = false;
    const prefix = els.answer.value.trim();
    let finals = "";
    els.mic.textContent = "듣는 중… 중지";
    session.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const piece = event.results[i][0].transcript;
        if (event.results[i].isFinal) finals += piece;
        else interim += piece;
      }
      const spoken = `${finals}${interim}`.trim();
      els.answer.value = [prefix, spoken].filter(Boolean).join("");
      report.presetId = "";
      clearPresetPress();
      updateAnswerMeta();
    };
    session.onerror = (event) => {
      els.micNote.textContent = `음성 인식 오류: ${event.error || "알 수 없음"}`;
    };
    session.onend = () => {
      recognition = null;
      els.mic.textContent = "받아쓰기";
    };
    try {
      session.start();
    } catch (error) {
      recognition = null;
      els.mic.textContent = "받아쓰기";
      els.micNote.textContent = errorText(error);
    }
  });
}

function clearPresetPress() {
  for (const button of els.presets.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", "false");
  }
  els.presetHint.textContent = "";
}

async function ensureTokenizer() {
  if (!tokenizerPromise) {
    const started = performance.now();
    tokenizerPromise = import("https://esm.sh/@patdx/kuromoji@1.0.4")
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
        const tokenizer = await builder.build();
        tokenizerLoadMs = performance.now() - started;
        return tokenizer;
      })
      .catch((error) => {
        tokenizerPromise = null;
        throw error;
      });
  }
  return tokenizerPromise;
}

async function runBaseline() {
  const answer = els.answer.value.trim();
  if (!answer) {
    els.actionNote.textContent = "먼저 일본어 답을 입력하세요.";
    return;
  }
  els.baselineBtn.disabled = true;
  els.baselineTime.textContent = "사전을 불러오는 중…";
  els.baselineOut.replaceChildren(paragraph("kuromoji 사전을 받는 중입니다. 처음에는 몇 초 걸립니다."));
  try {
    const tokenizer = await ensureTokenizer();
    const started = performance.now();
    const tokens = tokenizer.tokenize(answer);
    const analyzeMs = performance.now() - started;
    const findings = analyzeJapanese(answer, tokens);
    report.baseline = {
      answer,
      loadMs: tokenizerLoadMs,
      analyzeMs,
      findings,
      tokens: tokens.map((token) => ({
        surface: token.surface_form,
        pos: token.pos,
        detail: token.pos_detail_1,
        form: token.conjugated_form,
        basic: token.basic_form,
      })),
    };
    saveReport();
    renderBaseline(report.baseline);
    updateAnswerMeta();
  } catch (error) {
    els.baselineTime.textContent = "실패";
    els.baselineOut.replaceChildren(paragraph(`사전을 불러오지 못했습니다. ${errorText(error)}`));
  } finally {
    els.baselineBtn.disabled = false;
  }
}

function renderBaseline(result) {
  els.baselineTime.textContent = `사전 ${Math.round(result.loadMs)}ms · 분석 ${result.analyzeMs.toFixed(1)}ms`;
  const wrap = document.createElement("div");
  if (result.findings.length === 0) {
    wrap.append(paragraph("규칙으로 잡은 문제는 없습니다. 규칙이 좁아서, 틀린 문장도 통과할 수 있습니다."));
  } else {
    for (const finding of result.findings) {
      const row = document.createElement("p");
      row.className = "finding";
      const kind = document.createElement("span");
      kind.className = "kind";
      kind.textContent = FINDING_LABELS[finding.kind] || finding.kind;
      const fix = finding.fix ? ` → ${finding.fix}` : finding.span ? " → 삭제" : "";
      row.append(kind, document.createTextNode(`${finding.span ? `「${finding.span}」${fix}. ` : ""}${finding.message}`));
      wrap.append(row);
    }
  }
  const tokenTitle = document.createElement("p");
  tokenTitle.className = "hint";
  tokenTitle.textContent = "형태소";
  const tokens = document.createElement("div");
  tokens.className = "tokens";
  for (const token of result.tokens) {
    const pill = document.createElement("span");
    pill.className = "tok";
    pill.append(document.createTextNode(token.surface));
    const small = document.createElement("small");
    small.textContent = token.pos;
    pill.append(small);
    tokens.append(pill);
  }
  wrap.append(tokenTitle, tokens);
  els.baselineOut.replaceChildren(wrap);
}

async function ensureWebllm() {
  if (!webllmModule) {
    webllmModule = await import(WEBLLM_URL);
  }
  return webllmModule;
}

function confirmDownload(model, cached) {
  if (!shouldConfirmDownload({ cached, loaded: loadedModelId === model.id })) return Promise.resolve(true);
  const size = formatSizeMB(model.downloadMB + model.wasmMB);
  const lines = [
    cached
      ? `${model.name}은 캐시에 있는 것으로 보입니다. 그래도 GPU에 올리는 데 메모리를 씁니다.`
      : `${model.name} 가중치를 ${size} 받습니다. Wi-Fi에서 진행하세요.`,
  ];
  if (env.mobile && model.tier !== "s24") {
    lines.push("S24(8GB)에서는 이 크기에서 탭이 종료되는 경우가 있습니다. S26 Ultra나 PC에서 비교하세요.");
  }
  if (model.tier === "desktop-high") {
    lines.push("약 4GB 이상이며 GPU 메모리도 약 5GB가 필요합니다. 고사양 PC가 아니면 취소하세요.");
  }
  const overLimit = limitNotes(model, {
    maxBufferMB: env.webgpu?.maxBufferMB || 0,
    deviceMemoryGB: env.deviceMemory,
  });
  if (overLimit.length) lines.push(`${overLimit.join(" ")} 그래도 시도할 수 있습니다.`);
  return askConfirm("모델 다운로드", lines.join(" "), "받기", false);
}

function askConfirm(title, text, okLabel, danger) {
  els.dialogTitle.textContent = title;
  els.dialogText.textContent = text;
  els.dialogOk.textContent = okLabel;
  els.dialogOk.classList.toggle("danger", danger);
  els.dialogOk.classList.toggle("primary", !danger);
  els.dialog.showModal();
  return new Promise((resolve) => {
    els.dialog.addEventListener(
      "close",
      () => resolve(els.dialog.returnValue === "ok"),
      { once: true },
    );
  });
}

async function runLlm() {
  const answer = els.answer.value.trim();
  const model = selectedModel();
  if (!answer) {
    els.actionNote.textContent = "먼저 일본어 답을 입력하세요.";
    return;
  }
  if (!env.webgpu?.ok) {
    els.actionNote.textContent = "WebGPU가 없어 LLM을 실행할 수 없습니다.";
    return;
  }
  busy = true;
  updateModelPanel();
  els.actionNote.textContent = "";
  els.llmTime.textContent = "규칙 검사 중…";
  if (report.baseline?.answer !== answer) await runBaseline();
  const findings = report.baseline?.answer === answer ? report.baseline.findings : [];
  showProgress(0, "WebLLM을 불러오는 중…");
  const progressLog = [];
  let loadStage = "start";
  try {
    const webllm = await ensureWebllm();
    let cached = false;
    try {
      cached = await webllm.hasModelInCache(model.id);
    } catch {
      cached = false;
    }
    els.cacheNote.textContent = cached ? "이 모델은 캐시에 있습니다" : "이 모델은 아직 캐시에 없습니다";
    const accepted = await confirmDownload(model, cached);
    if (!accepted) {
      els.llmTime.textContent = "취소됨";
      hideProgress();
      return;
    }
    if (navigator.storage?.persist) {
      try {
        await navigator.storage.persist();
      } catch {
        /* persistence is optional */
      }
    }
    const loadStarted = performance.now();
    const recordProgress = (text) => {
      if (!text) return;
      progressLog.push(text);
      showProgress(progressLog.length ? Math.min(0.99, progressLog.length / 20) : 0, text);
    };
    loadStage = "reload";
    await ensureLoaded({
      modelId: model.id,
      chatOpts: { context_window_size: contextWindowFor(model) },
      loadedId: engine && loadedModelId === model.id ? loadedModelId : null,
      onProgress: recordProgress,
      reload: (modelId, chatOpts) => reloadSelectedModel(webllm, modelId, chatOpts, recordProgress),
      confirm: (modelId) => confirmModelLoaded(engine, modelId),
    });
    loadStage = "generate";
    const loadMs = performance.now() - loadStarted;
    loadedModelId = model.id;
    hideProgress();
    els.llmTime.textContent = "생성하는 중…";
    let generation;
    try {
      generation = await generateFeedback(answer, model, findings);
    } catch (error) {
      if (!isModelNotLoadedError(error)) throw error;
      loadStage = "reload-after-error";
      recordProgress(`생성 중 모델이 없어 다시 불러옵니다: ${errorText(error)}`);
      loadedModelId = null;
      await ensureLoaded({
        modelId: model.id,
        chatOpts: { context_window_size: contextWindowFor(model) },
        loadedId: null,
        onProgress: recordProgress,
        reload: (modelId, chatOpts) => reloadSelectedModel(webllm, modelId, chatOpts, recordProgress),
        confirm: (modelId) => confirmModelLoaded(engine, modelId),
      });
      loadedModelId = model.id;
      loadStage = "generate-retry";
      generation = await generateFeedback(answer, model, findings);
    }
    const hybrid = validateHybrid(answer, findings, generation.parsed, applyRuleFixes);
    report.llm = {
      modelId: model.id,
      modelName: model.name,
      downloadMB: model.downloadMB + model.wasmMB,
      context: contextWindowFor(model),
      cachedBeforeLoad: cached,
      loadMs,
      progressTail: progressLog.slice(-8).join(" | "),
      progressLog,
      loadStage,
      loadError: "",
      worker: usingWorker,
      answer,
      ...generation,
      hybrid,
      qualityWarnings: hybrid.warnings,
    };
    saveReport();
    renderLlm(report.llm);
    refreshCacheNote();
  } catch (error) {
    hideProgress();
    const text = errorText(error);
    const memory = /out of memory|device.?lost|DeviceLost|OOM/i.test(text);
    const shader = /ShaderModule|GPUPipelineError/i.test(text);
    els.llmTime.textContent = memory ? "메모리 부족" : "실패";
    const stage = error.loadStage || loadStage;
    const tail = progressLog.slice(-2).join(" | ");
    const detail = memory
      ? memoryMessage(text)
      : shader
        ? `이 GPU가 모델 셰이더를 컴파일하지 못했습니다. 소프트웨어 WebGPU나 오래된 드라이버에서 자주 나고, 휴대폰 Chrome의 실제 GPU에서는 통과할 수 있습니다. (${text})`
        : text;
    const shown = `${detail}\n단계: ${stage}${tail ? `\n진행: ${tail}` : ""}`;
    els.llmOut.replaceChildren(paragraph(shown));
    loadedModelId = null;
    report.llm = {
      failed: true,
      error: shown,
      loadError: text,
      loadStage: error.loadStage || loadStage,
      progressLog,
      progressTail: progressLog.slice(-8).join(" | "),
      modelId: model.id,
      modelName: model.name,
      worker: usingWorker,
      outputPath: "failed",
      jsonModeError: text,
      answer,
    };
    saveReport();
    if (memory || isModelNotLoadedError(error)) await resetEngine();
  } finally {
    busy = false;
    updateModelPanel();
  }
}

function memoryMessage(detail) {
  return `탭 메모리가 부족하거나 GPU 장치가 끊겼습니다. 다른 탭을 닫고 기본 모델인 Qwen3.5 2B를 쓰세요. iPhone Safari는 같은 모델도 더 쉽게 종료됩니다. (${detail})`;
}

async function confirmModelLoaded(activeEngine, modelId) {
  if (!activeEngine || typeof activeEngine.runtimeStatsText !== "function") return false;
  try {
    await activeEngine.runtimeStatsText(modelId);
    return true;
  } catch (error) {
    if (isModelNotLoadedError(error)) return false;
    throw error;
  }
}

async function reloadSelectedModel(webllm, modelId, chatOpts, onProgress) {
  const config = {
    initProgressCallback: (report) => onProgress(report?.text || ""),
  };
  if (!engine) {
    try {
      engine = await createWorkerEngine(webllm, modelId, config, chatOpts);
      usingWorker = true;
      return;
    } catch (error) {
      await resetEngine();
      if (!error?.workerBoot) throw error;
      usingWorker = false;
      els.actionNote.textContent = "워커를 쓰지 못해 메인 스레드에서 실행합니다. 생성 중 화면이 잠깐 멈출 수 있습니다.";
      engine = await webllm.CreateMLCEngine(modelId, config, chatOpts);
      return;
    }
  }
  if (typeof engine.setInitProgressCallback === "function") {
    engine.setInitProgressCallback(config.initProgressCallback);
  }
  await engine.reload(modelId, chatOpts);
}

async function createWorkerEngine(webllm, modelId, config, chatOpts) {
  const created = new Worker(new URL(`./worker.js?v=${encodeURIComponent(BUILD_SHA)}`, import.meta.url), {
    type: "module",
  });
  let sawProgress = false;
  const workerConfig = {
    initProgressCallback(progress) {
      sawProgress = true;
      config.initProgressCallback(progress);
    },
  };
  let bootError = null;
  const onBootError = (event) => {
    bootError = new Error(event.message || "worker error");
  };
  created.addEventListener("error", onBootError);
  try {
    const instance = await webllm.CreateWebWorkerMLCEngine(created, modelId, workerConfig, chatOpts);
    created.removeEventListener("error", onBootError);
    worker = created;
    return instance;
  } catch (error) {
    created.removeEventListener("error", onBootError);
    created.terminate();
    const wrapped = error instanceof Error ? error : new Error(errorText(error));
    if (bootError && !/ModelNotLoaded|out of memory|device.?lost/i.test(wrapped.message)) {
      wrapped.message = `${wrapped.message} (worker: ${bootError.message})`;
    }
    if (!sawProgress) wrapped.workerBoot = true;
    throw wrapped;
  }
}

async function resetEngine() {
  const current = engine;
  const currentWorker = worker;
  engine = null;
  worker = null;
  loadedModelId = null;
  usingWorker = false;
  try {
    await current?.unload();
  } catch {
    /* already lost */
  }
  currentWorker?.terminate();
}

function asError(error) {
  if (error instanceof Error) return error;
  return new Error(errorText(error));
}

/** WebLLM's worker posts failures as strings. A dead worker fires error instead. */
function nextChunk(iterator) {
  const pending = iterator.next().then(
    (value) => value,
    (error) => {
      throw asError(error);
    },
  );
  if (!worker) return pending;
  return new Promise((resolve, reject) => {
    const onError = (event) => {
      reject(new Error(event.message || "worker error"));
    };
    worker.addEventListener("error", onError);
    pending.then(
      (value) => {
        worker?.removeEventListener("error", onError);
        resolve(value);
      },
      (error) => {
        worker?.removeEventListener("error", onError);
        reject(asError(error));
      },
    );
  });
}

async function readStream(request) {
  const started = performance.now();
  let ttftMs = null;
  let raw = "";
  let usage = null;
  const streamNode = document.createElement("pre");
  streamNode.id = "llm-stream";
  els.llmOut.replaceChildren(streamNode);
  const stream = await engine.chat.completions.create(request);
  const iterator = stream[Symbol.asyncIterator]();
  while (true) {
    const step = await nextChunk(iterator);
    if (step.done) break;
    const chunk = step.value;
    const delta = chunk?.choices?.[0]?.delta?.content || "";
    if (delta) {
      if (ttftMs === null) ttftMs = performance.now() - started;
      raw += delta;
      streamNode.textContent = raw;
    }
    if (chunk?.usage) usage = chunk.usage;
  }
  raw = stripEmptyThink(raw);
  streamNode.textContent = raw;
  return { ttftMs, totalMs: performance.now() - started, usage, raw };
}

async function generateFeedback(answer, model, findings) {
  const repaired = applyRuleFixes(answer, findings);
  const request = {
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userPrompt(repaired, findings) },
    ],
    temperature: 0.2,
    top_p: 0.85,
    max_tokens: polishMaxTokens(repaired),
    stream: true,
    stream_options: { include_usage: true },
  };
  if (model.qwen3) request.extra_body = { enable_thinking: false };

  const attempt = await runJsonThenPlain(async (nextRequest) => {
    if (!nextRequest.response_format) {
      els.llmTime.textContent = "JSON 모드가 실패해 일반 생성으로 다시 시도합니다…";
    }
    return readStream(nextRequest);
  }, request, jsonObjectFormat(findings));
  const parsed = parseFeedback(attempt.result.raw);
  return {
    ...attempt.result,
    parsed,
    outputPath: attempt.outputPath,
    jsonModeError: attempt.jsonModeError,
  };
}

function renderLlm(result) {
  const extra = result.usage?.extra || {};
  const decode = numberOrNull(extra.decode_tokens_per_s);
  const prefill = numberOrNull(extra.prefill_tokens_per_s);
  const engineTtft = numberOrNull(extra.time_to_first_token_s);
  const hybrid = result.hybrid || {
    explanations: [],
    notes: [],
    rewrite: result.parsed?.rewrite || "",
    score: result.parsed?.score ?? null,
    warnings: result.qualityWarnings || [],
    repairedRewrite: false,
  };
  els.llmTime.textContent = result.parsed?.ok ? "구조화됨" : "원문만 표시";
  els.llmMetrics.hidden = false;
  els.llmMetrics.replaceChildren(
    metric(`${Math.round(result.loadMs)}ms`, "불러오기"),
    metric(result.ttftMs === null ? "—" : `${Math.round(result.ttftMs)}ms`, "첫 토큰"),
    metric(decode === null ? "—" : decode.toFixed(1), "토큰/초"),
    metric(`${(result.totalMs / 1000).toFixed(1)}s`, "생성 시간"),
  );

  const wrap = document.createElement("div");
  const warnings = hybrid.warnings || [];
  if (warnings.length) {
    const box = document.createElement("div");
    box.className = "warning";
    const title = document.createElement("strong");
    title.textContent = "품질 경고";
    box.append(title);
    const list = document.createElement("ul");
    for (const warning of warnings) {
      const item = document.createElement("li");
      item.textContent = warning;
      list.append(item);
    }
    box.append(list);
    wrap.append(box);
  }
  const score = document.createElement("p");
  score.className = "score-box";
  const strong = document.createElement("strong");
  strong.textContent = hybrid.score === null || hybrid.score === undefined ? "—" : String(hybrid.score);
  score.append(strong, document.createTextNode(" / 5 자연스러움"));
  wrap.append(score);
  for (const item of hybrid.findings || []) {
    const card = document.createElement("div");
    card.className = "error-item";
    const fix = item.fix ? item.fix : item.span ? "삭제" : "—";
    card.append(line("틀린 부분", item.span ? `「${item.span}」 → ${fix}` : "—"));
    card.append(line("설명", item.message || "—"));
    wrap.append(card);
  }
  const rewrite = document.createElement("div");
  rewrite.className = "rewrite";
  rewrite.append(line("더 자연스러운 문장", hybrid.rewrite || "—"));
  rewrite.append(line("출처", rewriteSourceLabel(hybrid.rewriteSource)));
  wrap.append(rewrite);
  if (!result.parsed?.ok) {
    wrap.append(paragraph("JSON으로 읽지 못해 원문을 그대로 보여 줍니다. 오류 위치는 규칙 결과만 사용합니다."));
  }
  const rawBox = document.createElement("div");
  rawBox.className = "raw-box";
  const summary = document.createElement("p");
  summary.className = "hint";
  summary.textContent =
    result.outputPath === "json_object"
      ? "생성 경로: json_object (스키마 문자열)"
      : result.jsonModeError
        ? "생성 경로: 일반 텍스트 (JSON 모드 실패 후 재시도)"
        : "생성 경로: 일반 텍스트";
  const pre = document.createElement("pre");
  pre.textContent = result.raw || "(빈 출력)";
  rawBox.append(summary, pre);
  if (result.jsonModeError) {
    const details = document.createElement("details");
    const errorSummary = document.createElement("summary");
    errorSummary.textContent = "JSON 모드 오류";
    const errorPre = document.createElement("pre");
    errorPre.textContent = result.jsonModeError;
    details.append(errorSummary, errorPre);
    rawBox.append(details);
  }
  if (engineTtft !== null || prefill !== null) {
    const extraLine = document.createElement("p");
    extraLine.className = "hint";
    extraLine.textContent = `프롬프트 토큰 ${result.usage?.prompt_tokens ?? "—"} · 엔진 첫 토큰 ${engineTtft === null ? "—" : engineTtft.toFixed(2)}초 · 프리필 ${prefill === null ? "—" : prefill.toFixed(1)} 토큰/초 · 디코드 ${decode === null ? "—" : decode.toFixed(1)} 토큰/초 · 완료 토큰 ${result.usage?.completion_tokens ?? "—"}`;
    rawBox.append(extraLine);
  }
  wrap.append(rawBox);
  els.llmOut.replaceChildren(wrap);
}

function buildReportText() {
  const gpu = env.webgpu;
  const llm = report.llm;
  const baseline = report.baseline;
  const lines = [
    "SJPT on-device lab",
    `build: ${buildLabel(BUILD_SHA, BUILD_TIME)}`,
    `buildSha: ${BUILD_SHA.startsWith("__") ? "dev" : BUILD_SHA}`,
    `resultsBuild: ${report.savedBuild || (BUILD_SHA.startsWith("__") ? "dev" : BUILD_SHA)}`,
    `resultsSavedAt: ${report.savedAt || "this session"}`,
    `time: ${new Date().toISOString()}`,
    `page: ${location.href}`,
    `browser: ${env.browser.label}`,
    `chromium: ${env.browser.chromium || "none"}`,
    `ua: ${env.ua}`,
    `mobile: ${env.mobile}`,
    `ios: ${env.ios}`,
    `deviceMemoryGB: ${env.deviceMemory ?? "unknown"}`,
    `cpuThreads: ${env.cores ?? "unknown"}`,
    `webgpu: ${gpu ? describeWebGPU(gpu) : "not checked"}`,
    `shaderF16: ${gpu?.shaderF16 ?? "unknown"}`,
    `promptApi: ${env.prompt ? describePrompt(env.prompt) : "not checked"}`,
    `storageQuota: ${env.storage?.quota ?? "unknown"}`,
    `task: ${TASK}`,
    `preset: ${report.presetId || "custom"}`,
    `answer: ${els.answer.value.trim()}`,
  ];
  if (baseline) {
    lines.push(`baselineLoadMs: ${Math.round(baseline.loadMs)}`);
    lines.push(`baselineAnalyzeMs: ${baseline.analyzeMs.toFixed(1)}`);
    lines.push("baselineFindings:");
    if (baseline.findings.length === 0) lines.push("- none");
    for (const finding of baseline.findings) {
      lines.push(`- ${finding.id} [${finding.kind}] span: ${finding.span || "none"}`);
      lines.push(`  fix: ${finding.fix || "none"}`);
      lines.push(`  message: ${finding.message}`);
    }
    lines.push(`baselineTokens: ${baseline.tokens.map((token) => `${token.surface}/${token.pos}`).join(" ")}`);
  } else {
    lines.push("baseline: not run");
  }
  if (llm?.failed) {
    lines.push("llm: failed");
    lines.push(`model: ${llm.modelId || "unknown"}`);
    lines.push(`worker: ${llm.worker}`);
    lines.push(`loadStage: ${llm.loadStage || "unknown"}`);
    lines.push(`loadError: ${llm.loadError || llm.error || "none"}`);
    lines.push(`loadProgress: ${llm.progressTail || (llm.progressLog || []).slice(-8).join(" | ") || "none"}`);
    lines.push(`outputPath: ${llm.outputPath || "failed"}`);
    lines.push(`jsonModeError: ${llm.jsonModeError || "none"}`);
    lines.push(`llmError: ${llm.error || "none"}`);
  } else if (llm) {
    const extra = llm.usage?.extra || {};
    lines.push(`model: ${llm.modelId}`);
    lines.push(`downloadMB: ${llm.downloadMB}`);
    lines.push(`context: ${llm.context}`);
    lines.push(`cachedBeforeLoad: ${llm.cachedBeforeLoad}`);
    lines.push(`loadMs: ${Math.round(llm.loadMs)}`);
    lines.push(`loadStage: ${llm.loadStage || "generate"}`);
    lines.push(`loadError: ${llm.loadError || "none"}`);
    lines.push(`loadProgress: ${llm.progressTail || "none"}`);
    lines.push(`worker: ${llm.worker}`);
    lines.push(`outputPath: ${llm.outputPath || "unknown"}`);
    lines.push(`jsonMode: ${llm.outputPath === "json_object"}`);
    lines.push(`jsonModeError: ${llm.jsonModeError || "none"}`);
    lines.push(`ttftMs: ${llm.ttftMs === null ? "none" : Math.round(llm.ttftMs)}`);
    lines.push(`promptTokens: ${llm.usage?.prompt_tokens ?? "none"}`);
    lines.push(`engineTtftS: ${extra.time_to_first_token_s ?? "none"}`);
    lines.push(`prefillTokensPerSec: ${extra.prefill_tokens_per_s ?? "none"}`);
    lines.push(`decodeTokensPerSec: ${extra.decode_tokens_per_s ?? "none"}`);
    lines.push(`completionTokens: ${llm.usage?.completion_tokens ?? "none"}`);
    const hybrid = llm.hybrid;
    lines.push("qualityWarnings:");
    if (!llm.qualityWarnings?.length) lines.push("- none");
    for (const warning of llm.qualityWarnings || []) lines.push(`- ${warning}`);
    lines.push(`totalMs: ${Math.round(llm.totalMs)}`);
    lines.push(`parsed: ${llm.parsed.ok}`);
    lines.push(`score: ${hybrid?.score ?? llm.parsed.score ?? "none"}`);
    lines.push(`scoreCapped: ${hybrid?.scoreCapped === true}`);
    lines.push(`rewrite: ${hybrid?.rewrite || llm.parsed.rewrite || "none"}`);
    lines.push("llmRuleFindings:");
    const findings = hybrid?.findings || [];
    if (findings.length === 0) lines.push("- none");
    for (const item of findings) {
      lines.push(`- span: ${item.span || "none"} → ${item.fix || "삭제"}`);
      lines.push(`  message: ${item.message || "none"}`);
    }
    lines.push(`rewriteSource: ${hybrid?.rewriteSource || "none"}`);
    lines.push(`rewriteSourceLabel: ${rewriteSourceLabel(hybrid?.rewriteSource)}`);
    lines.push(`repairedRewrite: ${hybrid?.repairedRewrite === true}`);
    lines.push("raw:");
    lines.push(llm.raw);
  } else {
    lines.push("llm: not run");
  }
  return lines.join("\n");
}

async function copyReport() {
  const text = buildReportText();
  try {
    await navigator.clipboard.writeText(text);
    els.copyStatus.textContent = "결과를 복사했습니다.";
    els.actionNote.textContent = "결과를 복사했습니다. 메모장에 붙여 넣어 보내 주세요.";
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    els.actionNote.textContent = ok
      ? "결과를 복사했습니다."
      : "자동 복사에 실패했습니다. 브라우저 권한을 확인해 주세요.";
  }
}

function showProgress(value, text) {
  els.llmProgress.hidden = false;
  const amount = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
  els.llmProgressBar.value = amount;
  els.llmProgressText.textContent = text;
}

function hideProgress() {
  els.llmProgress.hidden = true;
}

function rewriteSourceLabel(source) {
  if (source === "llm") return "AI 다듬기";
  if (source === "llm-unchanged") return "규칙 수정 (그대로)";
  if (source === "rules") return "규칙 수정";
  if (source === "original") return "원문 유지";
  return "없음";
}

function paragraph(text) {
  const node = document.createElement("p");
  node.textContent = text;
  return node;
}

function line(label, value) {
  const node = document.createElement("p");
  const strong = document.createElement("strong");
  strong.textContent = `${label}: `;
  node.append(strong, document.createTextNode(value));
  return node;
}

function metric(value, label) {
  const node = document.createElement("div");
  node.className = "metric";
  const strong = document.createElement("b");
  strong.textContent = value;
  const span = document.createElement("span");
  span.textContent = label;
  node.append(strong, span);
  return node;
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "알 수 없음";
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)}GB`;
  return `${Math.round(bytes / (1024 * 1024))}MB`;
}

function numberOrNull(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function errorText(error) {
  if (!error) return "알 수 없는 오류";
  if (typeof error === "string") return error;
  return error.message || String(error);
}

function saveReport() {
  const sha = BUILD_SHA.startsWith("__") ? "dev" : BUILD_SHA;
  report.savedAt = new Date().toISOString();
  report.savedBuild = sha;
  try {
    sessionStorage.setItem(
      REPORT_KEY,
      serializeReport({
        savedAt: report.savedAt,
        build: sha,
        presetId: report.presetId,
        answer: els.answer.value,
        baseline: report.baseline,
        llm: report.llm,
      }),
    );
  } catch {
    /* private mode or a full quota */
  }
}

function restoreReport() {
  let stored = null;
  try {
    stored = parseStoredReport(sessionStorage.getItem(REPORT_KEY));
  } catch {
    stored = null;
  }
  if (!stored || (!stored.baseline && !stored.llm)) return false;
  report.presetId = stored.presetId;
  report.baseline = stored.baseline;
  report.llm = stored.llm;
  report.savedAt = stored.savedAt;
  report.savedBuild = stored.build;
  if (stored.answer) els.answer.value = stored.answer;
  for (const button of els.presets.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.id === stored.presetId));
  }
  const preset = PRESETS.find((item) => item.id === stored.presetId);
  els.presetHint.textContent = preset ? preset.hint : "";
  if (stored.baseline) {
    renderBaseline(stored.baseline);
    els.baselineTime.textContent += " · 저장됨";
  }
  if (stored.llm?.failed) {
    els.llmTime.textContent = "실패 · 저장됨";
    els.llmOut.replaceChildren(paragraph(stored.llm.error || "이전 실행이 실패했습니다."));
  } else if (stored.llm?.parsed) {
    renderLlm(stored.llm);
    els.llmTime.textContent += " · 저장됨";
  }
  updateAnswerMeta();
  els.actionNote.textContent = "새로고침 전에 저장해 둔 검사 결과를 다시 보여 줍니다. 결과 복사에 포함됩니다.";
  return true;
}

async function clearPageCaches() {
  if (globalThis.caches?.keys) {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => !isModelWeightCache(key)).map((key) => caches.delete(key)));
  }
  if (navigator.serviceWorker?.getRegistrations) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((registration) => registration.unregister()));
  }
}

async function reloadFresh() {
  saveReport();
  els.actionNote.textContent = "페이지 캐시를 지우고 다시 불러옵니다. 받아 둔 모델은 남깁니다.";
  try {
    await clearPageCaches();
  } catch {
    /* the query string still bypasses the HTTP cache */
  }
  const url = new URL(location.href);
  const sha = BUILD_SHA.startsWith("__") ? "dev" : BUILD_SHA;
  url.searchParams.set("v", `${sha}-${Date.now()}`);
  location.replace(url.href);
}

async function deleteDownloadedModels() {
  const accepted = await askConfirm(
    "받은 모델 삭제",
    "이 사이트에 받아 둔 모델 가중치와 WASM을 지웁니다. 페이지와 저장된 검사 기록은 남고, 다음에 모델을 다시 받습니다.",
    "삭제",
    true,
  );
  if (!accepted) return;
  els.actionNote.textContent = "모델을 삭제하는 중…";
  try {
    await resetEngine();
    const webllm = await ensureWebllm();
    for (const model of [...MODELS, ...HELD_MODELS]) {
      await webllm.deleteModelAllInfoInCache(model.id);
    }
    els.actionNote.textContent = "받은 모델을 삭제했습니다.";
    await refreshCacheNote();
  } catch (error) {
    els.actionNote.textContent = `모델 삭제 실패: ${errorText(error)}`;
  }
}

function bootWebllm() {
  import(WEBLLM_URL)
    .then((mod) => {
      webllmModule = mod;
      return refreshCacheNote();
    })
    .catch(() => {
      els.cacheNote.textContent = "WebLLM 라이브러리를 불러오지 못했습니다. 네트워크를 확인하세요.";
    });
}

renderPresets();
renderModelSelect();
if (els.buildStamp) els.buildStamp.textContent = `빌드 ${buildLabel()}`;
const restored = restoreReport();
if (!restored) {
  updateAnswerMeta();
  applyPreset("particle");
}
setupMic();
els.answer.addEventListener("input", () => {
  report.presetId = "";
  clearPresetPress();
  updateAnswerMeta();
  saveReport();
});
els.modelSelect.addEventListener("change", updateModelPanel);
els.recommend.addEventListener("click", () => {
  const id = recommendedModelId({
    mobile: env.mobile,
    deviceMemory: env.deviceMemory,
    shaderF16: Boolean(env.webgpu?.shaderF16),
  });
  els.modelSelect.value = id;
  updateModelPanel();
  const model = modelById(id);
  els.actionNote.textContent = env.mobile
    ? `${model.name} 모델을 골랐습니다. S24급에서 먼저 시험하세요.`
    : `${model.name} 모델을 골랐습니다. 받기는 LLM 피드백을 누를 때 한 번 더 확인합니다.`;
});
els.baselineBtn.addEventListener("click", () => {
  runBaseline();
});
els.llmBtn.addEventListener("click", () => {
  runLlm();
});
els.copyBtn.addEventListener("click", () => {
  copyReport();
});
els.reloadBtn?.addEventListener("click", () => {
  reloadFresh();
});
els.deleteModelsBtn?.addEventListener("click", () => {
  deleteDownloadedModels();
});
runCapabilityCheck();
bootWebllm();
updateModelPanel();
