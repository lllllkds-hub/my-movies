import { describe, expect, it } from 'vitest';
import { boxesFromMap, groupRows, minAreaRect } from '../src/receipt/detect';

/** A probability map with filled, tilted bars, as the detector would give for text lines. */
function map(W: number, H: number, bars: { cx: number; cy: number; w: number; h: number; angle: number }[]) {
  const m = new Float32Array(W * H);
  for (const b of bars) {
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const u = (x - b.cx) * c + (y - b.cy) * s;
        const v = -(x - b.cx) * s + (y - b.cy) * c;
        if (Math.abs(u) < b.w / 2 && Math.abs(v) < b.h / 2) m[y * W + x] = 0.9;
      }
    }
  }
  return m;
}

describe('글자 줄 찾기', () => {
  it('기울어진 줄도 크기와 각도를 되찾는다', () => {
    for (const angle of [-0.3, -0.05, 0, 0.12, 0.4]) {
      const [box, ...rest] = boxesFromMap(map(200, 200, [{ cx: 100, cy: 100, w: 120, h: 14, angle }]), 200, 200);
      expect(rest).toEqual([]);
      expect(box!.cx).toBeCloseTo(100.5, -0.3);
      expect(box!.angle).toBeCloseTo(angle, 1);
      expect(box!.w).toBeGreaterThan(125);
      expect(box!.h).toBeGreaterThan(18);
      expect(box!.h).toBeLessThan(45);
    }
  });
  it('한 점이나 잡음에서 멈추지 않는다', () => {
    expect(minAreaRect([[3, 4]])).toMatchObject({ cx: 3, cy: 4, w: 0, h: 0 });
    expect(boxesFromMap(map(50, 50, [{ cx: 10, cy: 10, w: 1, h: 1, angle: 0 }]), 50, 50)).toEqual([]);
  });
  it('비스듬히 찍은 영수증도 같은 줄끼리 묶는다', () => {
    const tilt = 0.08;
    const at = (x: number, y: number, text: string) => ({
      text,
      box: { cx: x * Math.cos(tilt) - y * Math.sin(tilt), cy: x * Math.sin(tilt) + y * Math.cos(tilt), w: 90, h: 20, angle: tilt, score: 1 },
    });
    const rows = groupRows([at(500, 40, '5관'), at(60, 80, '좌석'), at(60, 40, '상영관'), at(500, 80, 'H12')]);
    expect(rows.map((r) => r.cells.map((c) => c.text))).toEqual([
      ['상영관', '5관'],
      ['좌석', 'H12'],
    ]);
  });
});
