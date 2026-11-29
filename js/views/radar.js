/**
 * Seven-part radar geometry. Agent C owns this file. No chart library.
 */

import { formatScore } from "./report.js?v=__BUILD_SHA__";

/**
 * @param {object[]} averages
 * @param {{ size?: number }} [opts]
 */
export function radarLayout(averages, { size = 320 } = {}) {
  const items = Array.isArray(averages) ? averages : [];
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.32;
  const step = (Math.PI * 2) / (items.length || 1);
  const axes = items.map((item, index) => {
    const angle = -Math.PI / 2 + step * index;
    const empty = Boolean(item.empty || !item.attempts);
    const value = empty ? 0 : Math.max(0, Math.min(100, Number(item.average) || 0));
    const reach = radius * (value / 100);
    return {
      part: item.part,
      average: empty ? 0 : item.average,
      attempts: item.attempts || 0,
      empty,
      emptyLabel: empty ? (item.emptyLabel || "기록 없음") : null,
      value,
      x: cx + Math.cos(angle) * reach,
      y: cy + Math.sin(angle) * reach,
      axisX: cx + Math.cos(angle) * radius,
      axisY: cy + Math.sin(angle) * radius,
      labelX: cx + Math.cos(angle) * (radius + size * 0.11),
      labelY: cy + Math.sin(angle) * (radius + size * 0.11),
    };
  });
  const rings = [0.25, 0.5, 0.75, 1].map((scale) =>
    axes.map((axis) => ({
      x: cx + (axis.axisX - cx) * scale,
      y: cy + (axis.axisY - cy) * scale,
    })),
  );
  return { size, cx, cy, radius, axes, rings };
}

/**
 * @param {object[]} averages
 * @param {(part: number) => string} [nameFor]
 */
export function radarLegend(averages, nameFor = (part) => `Part ${part}`) {
  return (averages ?? []).map((item) => {
    const empty = Boolean(item.empty || !item.attempts);
    return {
      part: item.part,
      name: nameFor(item.part),
      empty,
      attempts: item.attempts || 0,
      valueLabel: empty ? (item.emptyLabel || "기록 없음") : `${formatScore(item.average)}점 · ${item.attempts}회`,
    };
  });
}

/**
 * @param {{ x: number, y: number }[]} points
 */
export function pointsAttr(points) {
  return points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
}
