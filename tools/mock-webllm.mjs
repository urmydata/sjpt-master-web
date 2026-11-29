export function mockEngine() {
  return {
    runtimeStatsText: async () => "",
    setInitProgressCallback: () => {},
    reload: async () => {},
    unload: async () => {},
    chat: {
      completions: {
        create: async () =>
          (async function* () {
            const rewrite =
              "すみません、週末は予定がありますので、パーティーに行けません。";
            yield {
              choices: [
                { delta: { content: `{"rewrite":${JSON.stringify(rewrite)},"score":5}` } },
              ],
            };
          })(),
      },
    },
  };
}

export async function CreateMLCEngine(modelId, opts) {
  opts?.initProgressCallback?.({ progress: 1, text: "ready" });
  return mockEngine();
}

export async function CreateWebWorkerMLCEngine() {
  throw new Error("worker unavailable in tests");
}

export async function deleteModelAllInfoInCache() {}