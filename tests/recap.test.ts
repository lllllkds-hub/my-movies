import { describe, expect, it } from 'vitest';
import { makeBackup, readBackup } from '../src/lib/backup';
import { seatsOf, venue } from '../src/lib/places';
import { audience, recap, reel, rewatched, seatMap, words, yearBefore } from '../src/lib/recap';
import { deep, ground, hex, oklab, toneOf } from '../src/lib/tone';
import { actors, regulars, withActor } from '../src/lib/cast';
import type { Actor, Entry } from '../src/lib/types';

let n = 0;
type Film = Partial<Omit<Entry, 'movie'>> & { title?: string; runtime?: number; genres?: string[]; director?: string; tmdbId?: number; cast?: Actor[] };
const film = (date: string, { title, runtime, genres, director, tmdbId, cast, ...o }: Film = {}): Entry => ({
  id: `e${++n}`,
  date,
  movie: { tmdbId: tmdbId ?? null, title: title ?? `영화 ${n}`, ...(runtime && { runtime }), ...(genres && { genres }), ...(director && { director }), ...(cast && { cast }) },
  rating: 0,
  review: '',
  place: '',
  seat: '',
  ticket: false,
  cover: false,
  createdAt: n,
  updatedAt: n,
  ...o,
});
const names = (list: Entry[]) => list.map((e) => e.movie.title);

describe('좌석과 본 곳', () => {
  it('좌석 칸에서 줄과 번호를 읽고 상영관 이름은 건너뛴다', () => {
    const read = (s: string) => seatsOf(s).map((x) => `${x.name}${x.no}`);
    expect(read('IMAX관 H14, H15')).toEqual(['H열14', 'H열15']);
    expect(read('5관 H14')).toEqual(['H열14']);
    expect(read('MX4D 3관 f7')).toEqual(['F열7']);
    expect(read('H열 14번, 15번')).toEqual(['H열14', 'H열15']);
    expect(read('1관 라열 9번')).toEqual(['라열9']);
    expect(read('3열 5번')).toEqual(['3열5']);
    expect(seatsOf('1관 라열 9번')[0]!.row).toBe(4);
    for (const s of ['', '자유석', '2층 B구역', '7관']) expect(read(s)).toEqual([]);
  });
  it('극장, OTT, 집을 가리고 모르는 곳은 어느 쪽으로도 세지 않는다', () => {
    const at = (place: string, seat = '') => venue({ place, seat });
    expect(['CGV 왕십리', '롯데시네마 월드타워', 'LOTTE CINEMA 건대입구', '메가박스 코엑스', '씨네큐브 광화문', '서울아트시네마'].map((p) => at(p))).toEqual(Array(6).fill('cinema'));
    expect(['넷플릭스', '티빙', '디즈니+', 'Apple TV+', '왓챠'].map((p) => at(p))).toEqual(Array(5).fill('ott'));
    expect(['집', '친구 집', 'TV', '블루레이'].map((p) => at(p))).toEqual(Array(4).fill('home'));
    expect(at('대한')).toBeNull();
    expect(at('대한', 'C7')).toBe('cinema');
    expect(at('')).toBeNull();
  });
  it('나란히 앉은 두 자리도 그 줄에서 본 영화 한 편이다', () => {
    const map = seatMap([film('2026-01-01', { seat: 'H14, H15' }), film('2026-01-02', { seat: '2관 H15' }), film('2026-01-03', { seat: 'C3' }), film('2026-01-04')])!;
    expect(map).toMatchObject({ films: 3, rows: 8, cols: 15, topRows: [8], top: ['H열'], inTop: 2 });
    expect(map.taken.get('8-15')).toBe(2);
    expect(seatMap([film('2026-01-01')])).toBeNull();
  });
});

describe('연말 리캡 계산', () => {
  it('필름 한 바퀴는 24시간이고, 넘치는 영화는 다음 바퀴로 이어진다', () => {
    const list = Array.from({ length: 13 }, () => film('2026-03-01', { runtime: 115 }));
    const arcs = reel([...list, film('2026-03-02')]);
    expect(arcs).toHaveLength(14);
    expect(arcs[12]).toMatchObject({ day: 0, to: 1 });
    expect(arcs[13]).toMatchObject({ day: 1, from: 0 });
    expect(arcs[13]!.entry).toBe(arcs[12]!.entry);
    expect(arcs.reduce((s, a) => s + (a.to - a.from) * 1440, 0)).toBeCloseTo(13 * 115);
  });
  it('작년과는 같은 날까지만 견주고, 작년 기록이 중간에 시작됐으면 견주지 않는다', () => {
    const last = [film('2025-01-20'), film('2025-06-01'), film('2025-12-30')];
    expect(yearBefore(last, 2026, '2026-06-30')).toBe(2);
    expect(yearBefore(last, 2026, '2027-01-05')).toBe(3);
    expect(yearBefore([film('2025-09-01')], 2026, '2026-12-28')).toBeNull();
    expect(yearBefore([film('2024-05-05'), film('2025-09-01')], 2026, '2026-12-28')).toBe(1);
    expect(yearBefore([film('2024-05-05')], 2026, '2026-12-28')).toBeNull();
  });
  it('여러 번 본 영화는 많이 본 순서다', () => {
    const list = [film('2026-01-01', { title: '가' }), film('2026-01-02', { title: '나', tmdbId: 7 }), film('2026-01-03', { title: '가' }), film('2026-01-04', { title: '나 (재개봉)', tmdbId: 7 }), film('2026-01-05', { title: '나', tmdbId: 7 }), film('2026-01-06', { title: '다' })];
    expect(rewatched(list).map((f) => [f.movie.title, f.times])).toEqual([['나', 3], ['가', 2]]);
  });
  it('한줄평은 가장 좋았거나 별로였던 영화를 본 순서로 고른다', () => {
    const list = [film('2026-01-01', { title: '보통', rating: 3, review: '그럭저럭' }), film('2026-01-02', { title: '최악', rating: 0.5, review: '졸았다' }), film('2026-01-03', { title: '말 없음', rating: 5 }), film('2026-01-04', { title: '최고', rating: 5, review: '울었다' }), film('2026-01-05', { title: '또 보통', rating: 3.5, review: '음' })];
    expect(names(words(list, 2))).toEqual(['최악', '최고']);
    expect(words(list, 8)).toHaveLength(4);
  });
  it('관객 이름은 가장 많이 본 요일과 장르로 짓는다', () => {
    // 2026-01-04, 11 and 18 are Sundays.
    expect(audience([film('2026-01-04', { genres: ['드라마'] }), film('2026-01-11', { genres: ['드라마', '로맨스'] }), film('2026-01-14', { genres: ['액션'] })])).toBe('일요일의 드라마 관객');
    expect(audience([film('2026-01-03', { genres: ['SF', '액션'] }), film('2026-01-04', { genres: ['액션', 'SF'] })])).toBe('주말의 액션·SF 관객');
    expect(audience([film('2026-01-05'), film('2026-01-06')])).toBe('2편을 본 관객');
  });
  it('별점이 가장 높은 영화가 여럿이면 고른 영화가 올해의 영화다', () => {
    const a = film('2026-01-01', { title: '가', rating: 5 });
    const b = film('2026-02-01', { title: '나', rating: 5 });
    const again = film('2026-03-01', { title: '가', rating: 5 });
    const low = film('2026-04-01', { title: '다', rating: 3, pick: true });
    const of = (...list: Entry[]) => recap(list, 2026, '2026-12-28');
    expect(of(a, b, low)).toMatchObject({ best: null });
    // The same film seen twice is offered once, and needs no choice when it is the only one.
    expect(names(of(a, b, again, low).top).sort()).toEqual(['가', '나']);
    expect(of(a, again, low).best!.movie.title).toBe('가');
    const chosen = { ...again, pick: true as const };
    expect(of(a, b, chosen, low).best).toBe(chosen);
    expect(of(a, b, chosen, low).top).toContain(chosen);
    expect(of(film('2026-01-01')).best).toBeNull();
  });
  it('한 해를 한 번에 센다', () => {
    const r = recap(
      [
        film('2025-12-31', { runtime: 999 }),
        film('2026-01-03', { title: '가', runtime: 100, rating: 4, place: 'CGV 왕십리', director: '감독 A' }),
        film('2026-08-08', { title: '나', runtime: 150, rating: 4.5, place: '넷플릭스', director: '감독 A, 감독 B' }),
        film('2026-08-08', { title: '가', runtime: 100, place: '집', director: '감독 A', review: '다시 봐도 좋다' }),
      ],
      2026,
      '2026-12-28',
    );
    expect(r).toMatchObject({ when: '올해', span: 12, topMonths: [7], topDays: [6], weekend: 3, busiest: { count: 2, days: ['2026-08-08'] }, venues: { cinema: 1, ott: 1, home: 1 }, reviews: 1, director: { name: '감독 A', count: 2 } });
    expect(r.sum.minutes).toBe(350);
    expect(r.longest!.movie.title).toBe('나');
    expect(r.ratings).toEqual([0, 0, 0, 0, 0, 0, 0, 1, 1, 0]);
    expect(recap(r.list, 2026, '2027-01-02').when).toBe('2026년');
  });
  it('고른 올해의 영화는 백업에도 남는다', async () => {
    const all = [film('2026-01-01', { rating: 5, pick: true }), film('2026-01-02', { rating: 5 })];
    const back = readBackup(await (await makeBackup(all, async () => null)).text());
    expect(back.entries.map((e) => e.pick)).toEqual([true, undefined]);
  });
});

describe('포스터 색', () => {
  const pixels = (...parts: [number, number, number, number][]) => parts.flatMap(([r, g, b, times]) => Array.from({ length: times }, () => [r, g, b, 255]).flat());
  it('넓은 검정보다 눈에 띄는 색을 고르고, 흑백 포스터에는 색을 만들지 않는다', () => {
    const red = toneOf(pixels([8, 8, 10, 800], [210, 30, 40, 60], [240, 240, 240, 100]));
    expect(red.h > 345 || red.h < 45).toBe(true);
    expect(toneOf(pixels([10, 10, 10, 500], [128, 128, 128, 300], [250, 250, 250, 200])).c).toBe(0);
    expect(toneOf([]).c).toBe(0);
  });
  it('어떤 포스터 색이 바탕이 되어도 그 위의 글자가 읽힌다', () => {
    const light = (hexColour: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hexColour.slice(i, i + 2), 16) / 255) as [number, number, number];
      const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return { y: 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b), rgb: [r, g, b], lin };
    };
    /** Text of this opacity on the ground, as a contrast ratio. */
    const contrast = (colour: string, dark: boolean, alpha: number) => {
      const { y, rgb, lin } = light(colour);
      const mixed = rgb.map((v) => lin(v * (1 - alpha) + (dark ? alpha : 0)));
      const t = 0.2126 * mixed[0]! + 0.7152 * mixed[1]! + 0.0722 * mixed[2]!;
      return (Math.max(y, t) + 0.05) / (Math.min(y, t) + 0.05);
    };
    let lowest = 99;
    for (let h = 0; h < 360; h += 3) {
      for (const c of [0, 0.04, 0.08, 0.12, 0.2, 0.3]) {
        const g = ground({ h, c });
        // The soft text of story.css: 74% white, 60% black.
        lowest = Math.min(lowest, contrast(g.colour, g.dark, g.dark ? 0.74 : 0.6), contrast(deep({ h, c }), true, 0.74));
      }
    }
    expect(lowest).toBeGreaterThan(4.5);
  });
  it('색을 만들었다가 다시 읽으면 같은 색이다', () => {
    const [l, a, b] = oklab(...([1, 3, 5].map((i) => parseInt(hex(0.6, 0.1, 250).slice(i, i + 2), 16)) as [number, number, number]));
    expect(l).toBeCloseTo(0.6, 2);
    expect(Math.hypot(a, b)).toBeCloseTo(0.1, 2);
    expect((Math.atan2(b, a) * 180) / Math.PI + 360).toBeCloseTo(250, 0);
  });
});

describe('배우 기록', () => {
  const [a, b, c]: [Actor, Actor, Actor] = [{ id: 1, name: '가' }, { id: 2, name: '나', photo: '/b.jpg' }, { id: 3, name: '다' }];
  const list = [
    film('2026-01-01', { tmdbId: 10, cast: [a, b] }),
    film('2026-02-01', { tmdbId: 11, cast: [b, a, c] }),
    film('2026-02-09', { tmdbId: 11, cast: [b, a, c] }),
    film('2026-03-01', { tmdbId: 12, cast: [{ id: 2, name: '나' }] }),
    film('2026-04-01', { tmdbId: 13, cast: [] }),
    film('2026-05-01'),
  ];

  it('같은 영화를 두 번 봐도 한 편으로 세고, 편수가 같으면 주연이 앞에 온다', () => {
    expect(actors(list).map((m) => [m.actor.name, m.films.length])).toEqual([['나', 3], ['가', 2], ['다', 1]]);
    expect(actors(list)[0]!.actor.photo).toBe('/b.jpg');
    expect(actors([list[0]!, film('2026-06-01', { tmdbId: 14, cast: [a, b] })]).map((m) => m.actor.name)).toEqual(['가', '나']);
  });
  it('리캡에는 두 편 넘게 만난 배우만 나온다', () => {
    expect(recap(list, 2026, '2026-12-30').cast.map((m) => m.actor.name)).toEqual(['나', '가']);
    expect(regulars(list.slice(3))).toEqual([]);
  });
  it('배우가 나온 기록은 다시 본 것까지 모두 찾는다', () => {
    expect(withActor(list, 3).map((e) => e.date)).toEqual(['2026-02-01', '2026-02-09']);
  });
  it('백업에 배우가 남고, 이상한 배우는 빠진다', async () => {
    const back = readBackup(await (await makeBackup(list.slice(0, 1), async () => null)).text());
    expect(back.entries[0]!.movie.cast).toEqual([a, b]);
    const odd = { ...list[0]!, movie: { ...list[0]!.movie, cast: [{ id: 'x', name: '가' }, null, { id: 5, name: '라', photo: 'https://example.com/spy.png' }] } };
    expect(readBackup(JSON.stringify({ app: 'my-movies', version: 1, entries: [odd] })).entries[0]!.movie.cast).toEqual([{ id: 5, name: '라' }]);
  });
});
