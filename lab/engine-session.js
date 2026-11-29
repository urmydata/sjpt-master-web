/**
 * Load sequencing for WebLLM.
 *
 * `MLCEngine.reload()` treats an aborted reload as success and returns with
 * no pipeline. Chat then throws ModelNotLoadedError. Always confirm the
 * selected id is actually loaded before generating, and reload again if a
 * later chat finds the model missing.
 */

export function errorText(error) {
  if (!error) return "알 수 없는 오류";
  if (typeof error === "string") return error;
  return error.message || String(error);
}

export function isModelNotLoadedError(error) {
  return /ModelNotLoaded|SpecifiedModelNotFound|not loaded before|Model not loaded/i.test(errorText(error));
}

/**
 * @param {{
 *   modelId: string,
 *   chatOpts: object,
 *   loadedId: string | null,
 *   reload: (modelId: string, chatOpts: object) => Promise<void>,
 *   confirm: (modelId: string) => Promise<boolean>,
 *   onProgress?: (text: string) => void,
 * }} session
 */
export async function ensureLoaded(session) {
  const progress = [];
  const note = (text) => {
    progress.push(text);
    session.onProgress?.(text);
  };
  if (session.loadedId === session.modelId && (await session.confirm(session.modelId))) {
    note(`already loaded ${session.modelId}`);
    return { progressLog: progress, reloaded: false };
  }
  note(`reload ${session.modelId}`);
  try {
    await session.reload(session.modelId, session.chatOpts);
  } catch (error) {
    const wrapped = error instanceof Error ? error : new Error(errorText(error));
    wrapped.loadStage = "reload";
    wrapped.progressLog = progress;
    throw wrapped;
  }
  note(`confirm ${session.modelId}`);
  let loaded = false;
  try {
    loaded = await session.confirm(session.modelId);
    if (!loaded) {
      note(`confirm failed, reload again ${session.modelId}`);
      await session.reload(session.modelId, session.chatOpts);
      loaded = await session.confirm(session.modelId);
    }
  } catch (error) {
    const wrapped = error instanceof Error ? error : new Error(errorText(error));
    wrapped.loadStage = "confirm";
    wrapped.progressLog = progress;
    throw wrapped;
  }
  if (!loaded) {
    const wrapped = new Error(
      `Reload returned but ${session.modelId} is not loaded. WebLLM treats an aborted reload as success. Progress: ${progress.join(" | ")}`,
    );
    wrapped.loadStage = "confirm";
    wrapped.progressLog = progress;
    throw wrapped;
  }
  note(`loaded ${session.modelId}`);
  return { progressLog: progress, reloaded: true };
}

/**
 * Generate only after the selected model is confirmed loaded.
 * One ModelNotLoadedError reloads and tries generation once more.
 */
export async function generateAfterLoad(session, generate) {
  let stage = "load";
  const progress = [];
  const onProgress = (text) => {
    progress.push(text);
    session.onProgress?.(text);
  };
  try {
    const loaded = await ensureLoaded({ ...session, onProgress });
    stage = "generate";
    try {
      const result = await generate();
      return { result, loadStage: stage, progressLog: [...loaded.progressLog, ...progress.slice(loaded.progressLog.length)], reloaded: loaded.reloaded };
    } catch (error) {
      if (!isModelNotLoadedError(error)) throw error;
      stage = "reload-after-error";
      onProgress(`model missing during generate, reload ${session.modelId}`);
      await session.reload(session.modelId, session.chatOpts);
      const ok = await session.confirm(session.modelId);
      if (!ok) {
        const wrapped = new Error(errorText(error));
        wrapped.loadStage = "reload-after-error";
        wrapped.progressLog = progress;
        throw wrapped;
      }
      stage = "generate-retry";
      onProgress(`retry generate ${session.modelId}`);
      const result = await generate();
      return { result, loadStage: stage, progressLog: progress, reloaded: true };
    }
  } catch (error) {
    const wrapped = error instanceof Error ? error : new Error(errorText(error));
    if (!wrapped.loadStage) wrapped.loadStage = stage;
    if (!wrapped.progressLog) wrapped.progressLog = progress;
    throw wrapped;
  }
}
