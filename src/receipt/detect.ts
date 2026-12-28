/**
 * Turns the text-probability map of a DBNet detector into rotated text boxes.
 * Pure functions on typed arrays, so they run the same in a worker and in tests.
 */

/** A text line: centre, size along and across the reading direction, tilt in radians. */
export interface TextBox {
  cx: number;
  cy: number;
  w: number;
  h: number;
  angle: number;
  score: number;
}

type Pt = [number, number];

function convexHull(pts: Pt[]): Pt[] {
  if (pts.length < 3) return pts;
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (src: Pt[]) => {
    const out: Pt[] = [];
    for (const p of src) {
      while (out.length > 1 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(pts), ...half([...pts].reverse())];
}

/** Smallest rectangle around the points; `angle` is folded into (-45°, 45°]. */
export function minAreaRect(points: Pt[]): Omit<TextBox, 'score'> {
  const hull = convexHull(points);
  let best = { cx: points[0]![0], cy: points[0]![1], w: 0, h: 0, angle: 0 };
  let bestArea = Infinity;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i]!;
    const b = hull[(i + 1) % hull.length]!;
    let t = Math.atan2(b[1] - a[1], b[0] - a[0]);
    while (t > Math.PI / 4) t -= Math.PI / 2;
    while (t <= -Math.PI / 4) t += Math.PI / 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of hull) {
      const u = x * c + y * s;
      const v = -x * s + y * c;
      if (u < x0) x0 = u;
      if (u > x1) x1 = u;
      if (v < y0) y0 = v;
      if (v > y1) y1 = v;
    }
    const area = (x1 - x0) * (y1 - y0);
    if (area < bestArea) {
      bestArea = area;
      const u = (x0 + x1) / 2;
      const v = (y0 + y1) / 2;
      best = { cx: u * c - v * s, cy: u * s + v * c, w: x1 - x0, h: y1 - y0, angle: t };
    }
  }
  return best;
}

export function boxesFromMap(
  prob: ArrayLike<number>,
  W: number,
  H: number,
  { thresh = 0.3, boxThresh = 0.5, unclip = 1.6, maxBoxes = 400 } = {},
): TextBox[] {
  const on = new Uint8Array(W * H);
  // Threshold with a 2x2 dilation, as the reference post-processing does.
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (prob[y * W + x]! > thresh) {
        on[y * W + x] = 1;
        if (x + 1 < W) on[y * W + x + 1] = 1;
        if (y + 1 < H) on[(y + 1) * W + x] = 1;
        if (x + 1 < W && y + 1 < H) on[(y + 1) * W + x + 1] = 1;
      }
    }
  }
  const boxes: TextBox[] = [];
  const stack: number[] = [];
  for (let start = 0; start < on.length && boxes.length < maxBoxes; start++) {
    if (on[start] !== 1) continue;
    const rows = new Map<number, [number, number]>();
    let sum = 0;
    let n = 0;
    on[start] = 2;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % W;
      const y = (i - x) / W;
      sum += prob[i]!;
      n++;
      const r = rows.get(y);
      if (!r) rows.set(y, [x, x]);
      else if (x < r[0]) r[0] = x;
      else if (x > r[1]) r[1] = x;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= W) continue;
          const j = yy * W + xx;
          if (on[j] === 1) {
            on[j] = 2;
            stack.push(j);
          }
        }
      }
    }
    const score = sum / n;
    if (n < 10 || score < boxThresh) continue;
    const pts: Pt[] = [];
    for (const [y, [a, b]] of rows) pts.push([a, y], [b, y]);
    const r = minAreaRect(pts);
    if (Math.min(r.w, r.h) < 3) continue;
    const grow = ((r.w * r.h * unclip) / (2 * (r.w + r.h))) * 2;
    boxes.push({ ...r, w: r.w + grow, h: r.h + grow, score });
  }
  return boxes;
}

export interface Row<T> {
  cells: T[];
  /** Height of the tallest cell, used to spot the big print (titles). */
  height: number;
}

/** Groups boxes into printed rows, top to bottom, after undoing the overall tilt. */
export function groupRows<T extends { box: TextBox }>(items: T[]): Row<T>[] {
  if (!items.length) return [];
  const angles = items.filter((i) => i.box.w > i.box.h * 2).map((i) => i.box.angle).sort((a, b) => a - b);
  const tilt = angles.length ? angles[angles.length >> 1]! : 0;
  const c = Math.cos(-tilt);
  const s = Math.sin(-tilt);
  const placed = items
    .map((item) => ({ item, x: item.box.cx * c - item.box.cy * s, y: item.box.cx * s + item.box.cy * c, h: item.box.h }))
    .sort((a, b) => a.y - b.y);
  const rows: (typeof placed)[] = [];
  for (const p of placed) {
    const row = rows[rows.length - 1];
    const last = row && row.reduce((m, q) => (Math.abs(q.x - p.x) < Math.abs(m.x - p.x) ? q : m));
    if (row && last && Math.abs(last.y - p.y) < 0.55 * Math.min(last.h, p.h)) row.push(p);
    else rows.push([p]);
  }
  return rows.map((row) => ({
    cells: row.sort((a, b) => a.x - b.x).map((p) => p.item),
    height: Math.max(...row.map((p) => p.h)),
  }));
}
