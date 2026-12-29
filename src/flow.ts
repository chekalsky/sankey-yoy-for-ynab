import type { AnnualItem } from "./comparison";

type Node = { y: number; h: number; center: number };

// The dashboard and the PNG use different spacing but the same absolute scale
// across columns. Refunds affect the displayed totals, never ribbon thickness.
export function flowNodes(
  items: AnnualItem[], indices: number[], top: number, gap: number, available: number,
): Node[][] {
  const columns = indices.map((i) => items.map((item) => Math.max(0, item.values[i])));
  const totals = columns.map((values) => values.reduce((sum, v) => sum + v, 0));
  const scale = available / Math.max(1, ...totals);
  return columns.map((values) => {
    let y = top;
    return values.map((value) => {
      const h = value * scale;
      const node = { y, h, center: y + h / 2 };
      y += h + gap;
      return node;
    });
  });
}

export function ribbonPath(a: Node, b: Node, x1: number, x2: number) {
  const bend = (x2 - x1) * 0.48;
  return `M${x1},${a.y} C${x1 + bend},${a.y} ${x2 - bend},${b.y} ${x2},${b.y} L${x2},${b.y + b.h} C${x2 - bend},${b.y + b.h} ${x1 + bend},${a.y + a.h} ${x1},${a.y + a.h}Z`;
}
