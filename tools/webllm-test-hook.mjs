import { pathToFileURL } from "node:url";
import { WEBLLM_URL } from "../lab/models.js";

const mockUrl = pathToFileURL(new URL("./mock-webllm.mjs", import.meta.url).pathname).href;

export async function resolve(specifier, context, nextResolve) {
  if (specifier === WEBLLM_URL) {
    return { url: mockUrl, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}