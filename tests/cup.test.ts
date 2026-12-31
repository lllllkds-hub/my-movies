import { describe, expect, it } from 'vitest';
import { choicesFor, play, shuffle, type Choice } from '../src/lib/cup';

/** Chooses the lower number each time, and tells what was asked. */
function finish(order: number[], films: number[], places = 10, choices: Choice[] = []) {
  const said: Choice[] = [...choices];
  const asked: string[] = [];
  for (;;) {
    const { match, order: result } = play(order, films, said, places);
    if (!match) return { result, asked, said };
    asked.push(`${match.name} ${match.game}/${match.games}`);
    const [a, b] = match.pair;
    said.push(a < b ? [a, b] : [b, a]);
  }
}
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
/** Always the same mixed order. */
const mixed = (n: number, seed = 7) => {
  let r = seed * 1000;
  return shuffle(upTo(n), () => (r = (r * 16807) % 2147483647) / 2147483647);
};

describe('월드컵으로 순위 정하기', () => {
  it('고른 대로 1위부터 차례로 정한다', () => {
    for (const n of [1, 2, 3, 5, 8, 9, 10, 13, 16, 17, 24]) {
      for (const seed of [3, 7, 11]) expect(finish([], mixed(n, seed)).result).toEqual(upTo(Math.min(n, 10)));
    }
  });
  it('16강, 8강, 4강, 결승 다음에 2위부터 정한다', () => {
    const { asked } = finish([], mixed(13));
    expect(asked.slice(0, 12)).toEqual([...upTo(5).map((g) => `16강 ${g}/5`), ...upTo(4).map((g) => `8강 ${g}/4`), '4강 1/2', '4강 2/2', '결승 1/1']);
    expect(asked[12]).toMatch(/^2위 결정전 1\/[1-4]$/);
    expect(finish([], mixed(8)).asked[0]).toBe('8강 1/4');
    expect(finish([], mixed(2)).asked).toEqual(['결승 1/1']);
    expect(finish([], mixed(3)).asked).toEqual(['4강 1/1', '결승 1/1', ...(finish([], mixed(3)).asked.length > 2 ? ['2위 결정전 1/1'] : [])]);
  });
  it('이미 고른 것으로 알 수 있는 짝은 다시 묻지 않는다', () => {
    for (const seed of upTo(20)) {
      const { said } = finish([], mixed(13, seed));
      expect(said.length).toBeLessThanOrEqual(36);
      const pairs = said.map((c) => [...c].sort((a, b) => a - b).join());
      expect(new Set(pairs).size).toBe(pairs.length);
    }
  });
  it('정해진 순위를 차례로 알려 준다', () => {
    const films = mixed(13);
    const { said } = finish([], films);
    let before = 0;
    for (let i = 0; i < said.length; i++) {
      const { match } = play([], films, said.slice(0, i), 10);
      expect(match!.placed).toEqual(upTo(match!.placed.length));
      expect(match!.place).toBe(match!.placed.length + 1);
      expect(match!.placed.length).toBeGreaterThanOrEqual(before);
      before = match!.placed.length;
    }
  });
  it('이어서 나오는 영화는 같은 쪽에 둔다', () => {
    const films = mixed(13);
    const { said } = finish([], films);
    const pairs = said.map((_, i) => play([], films, said.slice(0, i), 10).match!.pair);
    let again = 0;
    pairs.forEach(([left, right], i) => {
      const last = pairs[i - 1];
      if (!last?.some((f) => f === left || f === right)) return;
      again++;
      expect(last[0] === right || last[1] === left).toBe(false);
    });
    expect(again).toBeGreaterThan(3);
  });
  it('고르는 중에 영화를 빼거나 더해도 앞서 고른 것을 살린다', () => {
    const films = mixed(13);
    const half = finish([], films).said.slice(0, 15);
    const less = finish([], films.filter((f) => f !== 1 && f !== 6), 10, half);
    expect(less.result).toEqual([2, 3, 4, 5, 7, 8, 9, 10, 11, 12]);
    const more = finish([], [...films, 0], 10, half);
    expect(more.result).toEqual([0, ...upTo(9)]);
    // Most of what was said before still counts.
    expect(more.asked.length).toBeLessThan(finish([], [...films, 0]).asked.length - 8);
  });
});

describe('순위가 있을 때 새 영화 넣기', () => {
  const order = upTo(13).map((n) => n * 10);

  it('새 영화만 몇 번 물어보고 제자리에 넣는다', () => {
    const { result, asked } = finish(order, [35]);
    expect(result.slice(0, 5)).toEqual([10, 20, 30, 35, 40]);
    expect(asked.length).toBeLessThanOrEqual(4);
    expect(new Set(asked)).toEqual(new Set(['새 영화 1/1']));
    expect(play(order, [35], [], 10).match).toMatchObject({ pair: [35, 60], place: 6, placed: order.slice(0, 10) });
  });
  it('열 편 안에 들지 못하면 그 뒤에 놓는다', () => {
    expect(finish(order, [105]).result.slice(8, 12)).toEqual([90, 100, 105, 110]);
    // Behind the tenth nothing is asked.
    expect(finish(order, [115]).result.slice(8, 12)).toEqual([90, 100, 115, 110]);
  });
  it('여러 편도 차례로 넣는다', () => {
    const { result, asked } = finish([20, 40], [30, 5, 50]);
    expect(result).toEqual([5, 20, 30, 40, 50]);
    expect(asked.at(-1)).toBe('새 영화 3/3');
  });
});

describe('몇 번 고르는지 미리 알려 주기', () => {
  it('실제로 고르는 횟수와 비슷하다', () => {
    for (const n of [5, 8, 10, 13, 16, 20]) {
      const real = upTo(30).map((seed) => finish([], mixed(n, seed)).asked.length);
      const mean = real.reduce((a, b) => a + b, 0) / real.length;
      expect(Math.abs(choicesFor(n, 10) - mean)).toBeLessThan(3.5);
    }
    expect([1, 2, 13].map((n) => choicesFor(n, 10))).toEqual([0, 1, 30]);
  });
});
