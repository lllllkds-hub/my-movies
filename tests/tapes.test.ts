import { describe, expect, it } from 'vitest';
import { arrange, inTwo, lettersOf, LOOKS, suits, swatches, type Look } from '../src/lib/tapes';

/** An image made of plain areas: a colour and the number of its points for each. */
const image = (...areas: [rgb: [number, number, number], points: number][]) => areas.flatMap(([rgb, n]) => Array.from({ length: n }, () => [...rgb, 255]).flat());

describe('포스터의 색', () => {
  it('넓은 색부터 차례로 찾는다', () => {
    const found = swatches(image([[20, 20, 60], 60], [[230, 220, 200], 30], [[200, 30, 30], 10]));
    expect(found.map((s) => s.share)).toEqual([0.6, 0.3, 0.1]);
    expect(found[1]!.l).toBeGreaterThan(0.85);
    expect(found[2]!.h).toBeGreaterThan(15);
    expect(found[2]!.h).toBeLessThan(40);
  });
  it('좁지만 눈에 띄는 색도 찾는다', () => {
    const [main, spot] = swatches(image([[18, 18, 18], 97], [[250, 210, 20], 3]));
    expect(main!.c).toBeLessThan(0.01);
    expect(spot!.c).toBeGreaterThan(0.15);
  });
  it('한 가지 색뿐이면 하나만 찾는다', () => {
    expect(swatches(image([[90, 90, 90], 50]))).toHaveLength(1);
  });
});

describe('테이프 모양', () => {
  const even = () => Object.fromEntries(LOOKS.map((look) => [look, 1])) as Record<Look, number>;
  const films = (n: number) => Array.from({ length: n }, (_, i) => ({ ...even(), [LOOKS[(i * 3) % 5]!]: 1 + i / 10 }));
  it('열 편이면 다섯 모양을 정해진 만큼 쓴다', () => {
    const looks = arrange(films(10));
    expect(LOOKS.map((look) => looks.filter((l) => l === look).length)).toEqual([3, 2, 2, 2, 1]);
  });
  it('몇 편이든 모두 정하고, 이웃끼리는 모양이 다르다', () => {
    for (let n = 1; n <= 10; n++) {
      const looks = arrange(films(n));
      expect(looks).toHaveLength(n);
      for (let i = 1; i < n; i++) expect(looks[i]).not.toBe(looks[i - 1]);
    }
  });
  it('어울리는 영화에 먼저 준다', () => {
    const list = Array.from({ length: 10 }, even);
    list[6]!.round = 2;
    list[3]!.foot = 2;
    const looks = arrange(list);
    expect(looks[6]).toBe('round');
    expect(looks[3]).toBe('foot');
  });
  it('색이 강하면 둥근 그림이, 밝으면 연한 바탕이 어울린다', () => {
    const red = suits(swatches(image([[210, 30, 40], 80], [[20, 10, 10], 20])));
    const grey = suits(swatches(image([[60, 60, 60], 80], [[20, 20, 20], 20])));
    const pale = suits(swatches(image([[235, 235, 230], 90], [[90, 90, 90], 10])));
    expect(red.round).toBeGreaterThan(1);
    expect(grey.round).toBeLessThan(0.1);
    expect(pale.foot).toBeGreaterThan(grey.foot);
  });
});

describe('테이프에 쓸 제목', () => {
  it('글꼴에 있는 글자로 된 제목만 쓴다', () => {
    expect(lettersOf('Le Fabuleux Destin d’Amélie Poulain')).toBe('Le Fabuleux Destin d’Amélie Poulain');
    expect(lettersOf('Sirāt')).toBe('Sirat');
    expect(lettersOf('WALL·E')).toBe('WALL·E');
    expect(lettersOf('1917')).toBe('1917');
    for (const other of ['고래의 시간', '君の名は。', 'Сталкер', 'Up 업', '…', '']) expect(lettersOf(other)).toBeNull();
  });
  it('두 줄로 나눌 때는 길이를 맞추고, 쌍점 뒤에서 먼저 나눈다', () => {
    const wide = (text: string) => text.length;
    expect(inTwo('The Lighthouse Keeper', wide)).toEqual(['The Lighthouse', 'Keeper']);
    expect(inTwo('Night Train: The Long Way Home', wide)).toEqual(['Night Train:', 'The Long Way Home']);
    expect(inTwo('Umbrella', wide)).toEqual(['Umbrella']);
  });
});
