/**
 * Character diff for short Japanese answers. Agent C owns this file.
 * @param {string} before
 * @param {string} after
 * @returns {{ type: "same" | "del" | "ins", text: string }[]}
 */
export function diffChars(before, after) {
  const source = Array.from(before ?? "");
  const target = Array.from(after ?? "");
  if (source.length * target.length > 250000) {
    return [
      source.length ? { type: "del", text: source.join("") } : null,
      target.length ? { type: "ins", text: target.join("") } : null,
    ].filter(Boolean);
  }
  const next = Array.from({ length: source.length + 1 }, () => new Uint32Array(target.length + 1));
  for (let i = source.length - 1; i >= 0; i -= 1) {
    for (let j = target.length - 1; j >= 0; j -= 1) {
      next[i][j] = source[i] === target[j] ? next[i + 1][j + 1] + 1 : Math.max(next[i + 1][j], next[i][j + 1]);
    }
  }
  const parts = [];
  const push = (type, char) => {
    const last = parts[parts.length - 1];
    if (last && last.type === type) last.text += char;
    else parts.push({ type, text: char });
  };
  let i = 0;
  let j = 0;
  while (i < source.length && j < target.length) {
    if (source[i] === target[j]) {
      push("same", source[i]);
      i += 1;
      j += 1;
    } else if (next[i + 1][j] >= next[i][j + 1]) {
      push("del", source[i]);
      i += 1;
    } else {
      push("ins", target[j]);
      j += 1;
    }
  }
  while (i < source.length) push("del", source[i++]);
  while (j < target.length) push("ins", target[j++]);
  return parts;
}

/**
 * @param {{ type: string }[]} parts
 */
export function diffHasChange(parts) {
  return parts.some((part) => part.type !== "same");
}
