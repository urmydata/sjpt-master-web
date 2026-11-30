Probe harness (not committed to repo). Run from /workspace/sjpt-test:
  node probe/run.mjs [cold]   # fresh-answer scoring table (cases.json) -> results-*.json
  node probe/model.mjs        # all 146 model answers, raw vs STT-style (no punctuation)
  node probe/stt.mjs          # findFillers / detectSilence / startCapture synthetic checks
  node probe/sr2.mjs ans.wav  # raw Web Speech API via PulseAudio speakers.monitor (headed Chrome, DISPLAY=:3)
  node probe/e2e.mjs Q3-01 a1.wav [stopAfterMs]  # LIVE site end-to-end: TTS audio -> STT -> grade
