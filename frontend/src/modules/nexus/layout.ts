import type { Entity, Edge, Key } from './graph';

export interface Point {
  x: number;
  y: number;
}
export interface Placement extends Point {
  node: Entity;
  slot: number;
}
export const dimensions = (small: boolean) =>
  small
    ? { width: 158, height: 82, dx: 100, dy: 117, polar: 226 }
    : { width: 192, height: 106, dx: 262, dy: 120, polar: 210 };

// Clockwise from upper left. Keep records sharing a foreign key adjacent where possible.
// Exhaustive search is bounded at 6! and runs only when the visible neighborhood changes.
const slots: number[][] = [
  [],
  [2],
  [0, 3],
  [0, 2, 4],
  [0, 2, 3, 5],
  [0, 1, 2, 3, 5],
  [0, 1, 2, 3, 4, 5],
];
export function arrange(root: Entity, others: Entity[], edges: Edge[], small: boolean) {
  const { dx, dy, polar } = dimensions(small);
  const points = [
    [-dx, -dy],
    [0, -polar],
    [dx, -dy],
    [dx, dy],
    [0, polar],
    [-dx, dy],
    [0, 0],
  ];
  const order = slots[others.length];
  const indexes = new Map(others.map((n, i) => [n.key, i]));
  const pairs = edges.flatMap((e) => {
    const a = indexes.get(e.from),
      b = indexes.get(e.to);
    return a == null || b == null ? [] : [[a, b]];
  });
  let best = Infinity,
    winner: number[] = [];
  function visit(permutation: number[]) {
    if (permutation.length === order.length) {
      const cost = pairs.reduce((sum, [a, b]) => {
        const d = Math.abs(permutation[a] - permutation[b]);
        return sum + Math.min(d, 6 - d) ** 2;
      }, 0);
      if (cost < best) {
        winner = permutation;
        best = cost;
      }
      return;
    }
    for (const s of order) if (!permutation.includes(s)) visit([...permutation, s]);
  }
  // Prefer invoices to the right and deals to the left when there is a tie.
  const preference = [3, 0, 5, 1, 4, 2];
  if (order.length) {
    for (const s of preference) if (order.includes(s)) visit([s]);
  }
  function place(node: Entity, slot: number): Placement {
    const [x, y] = points[slot];
    return { node, x, y, slot };
  }
  return [place(root, 6), ...others.map((node, i) => place(node, winner[i]))];
}
export function connections(edges: Edge[], nodes: Entity[]) {
  const keys = new Set<Key>(nodes.map((n) => n.key));
  return edges.filter((e) => keys.has(e.from) && keys.has(e.to));
}
export function connector(first: Placement, second: Placement, small: boolean) {
  const { width, height, dx } = dimensions(small);
  const w = width / 2,
    h = height / 2;
  const [a, b] = second.slot === 6 ? [second, first] : [first, second];
  const sx = Math.sign(b.x - a.x),
    sy = Math.sign(b.y - a.y);
  function curve(x: number, y: number, u: number, v: number, vertical = false) {
    const midX = (x + u) / 2,
      midY = (y + v) / 2;
    const controls = vertical ? `${x} ${midY} ${u} ${midY}` : `${midX} ${y} ${midX} ${v}`;
    return { d: `M${x} ${y} C${controls} ${u} ${v}`, x, y, u, v };
  }
  if (a.slot === 6) {
    if (!b.x) return curve(0, sy * h, 0, b.y - sy * h, true);
    return small
      ? curve(sx * 52, sy * h, b.x, b.y - sy * h, true)
      : curve(sx * w, sy * 18, b.x - sx * w, b.y);
  }
  if (a.x === b.x && a.x !== 0) {
    const offset = small ? Math.sign(a.x) * 34 : 0;
    return curve(a.x + offset, a.y + sy * h, b.x + offset, b.y - sy * h, true);
  }
  if (a.y * b.y > 0 && a.x * b.x === 0) {
    return small
      ? curve(a.x || b.x * 0.58, a.y + sy * h, b.x || a.x * 0.58, b.y - sy * h, true)
      : curve(
          a.x + sx * w,
          a.y + (a.x ? Math.sign(a.y) * 24 : 0),
          b.x - sx * w,
          b.y + (b.x ? Math.sign(b.y) * 24 : 0)
        );
  }
  // Route non-neighbor links around the central card.
  if (a.x !== b.x && Math.abs(a.x - b.x) > dx && !small && a.y === b.y)
    return curve(a.x + sx * w, a.y + Math.sign(a.y) * 22, b.x - sx * w, b.y + Math.sign(b.y) * 22);
  const side = Math.sign(a.x || b.x || 1);
  const lineX = small ? side * (dx + w + 10) : (side * dx) / 2;
  const x = a.x + (a.x ? Math.sign(lineX - a.x) : side) * w,
    y = a.y + (a.x ? Math.sign(a.y) * 17 : 0);
  const u = b.x + (b.x ? Math.sign(lineX - b.x) : side) * w,
    v = b.y + (b.x ? Math.sign(b.y) * 17 : 0);
  if (a.x * b.x < 0) {
    const gutter = small ? Math.sign(a.y) * (Math.abs(a.y) + h + 10) : Math.sign(a.y) * 72;
    const startY = a.y + (small ? Math.sign(a.y) : -Math.sign(a.y)) * h;
    const endY = b.y + (small ? Math.sign(b.y) : -Math.sign(b.y)) * h;
    const bend = small ? b.x + Math.sign(b.x) * (w + 10) : b.x / 2;
    const target = small ? b.y + Math.sign(b.y) * (h + 10) : Math.sign(b.y) * 72;
    return {
      x: a.x,
      y: startY,
      u: b.x,
      v: endY,
      d: `M${a.x} ${startY} V${gutter} H${bend} V${target} H${b.x} V${endY}`,
    };
  }
  return {
    x,
    y,
    u,
    v,
    d: `M${x} ${y} C${lineX} ${y} ${lineX} ${y} ${lineX} ${y + sy * 19} L${lineX} ${v - sy * 19} Q${lineX} ${v} ${u} ${v}`,
  };
}
