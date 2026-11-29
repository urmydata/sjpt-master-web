/**
 * Tiny DOM helpers. Agent C owns this file.
 */

const BOOLEAN_PROPS = new Set(["checked", "selected", "disabled", "hidden", "open", "readOnly"]);

/**
 * @param {string | null} namespace
 * @param {string} tag
 * @param {Record<string, unknown>} props
 * @param {unknown[]} children
 */
function create(namespace, tag, props = {}, children = []) {
  const node = namespace
    ? document.createElementNS(namespace, tag)
    : document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === "class") node.setAttribute("class", String(value));
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
    else if (BOOLEAN_PROPS.has(key)) node[key] = true;
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children) appendNode(node, child);
  return node;
}

function appendNode(node, child) {
  if (child == null || child === false) return;
  if (Array.isArray(child)) {
    for (const item of child) appendNode(node, item);
    return;
  }
  node.append(child instanceof Node ? child : document.createTextNode(String(child)));
}

export function h(tag, props, children) {
  return create(null, tag, props, children);
}

export function svg(tag, props, children) {
  return create("http://www.w3.org/2000/svg", tag, props, children);
}
