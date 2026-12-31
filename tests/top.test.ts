import { afterEach, describe, expect, it, vi } from 'vitest';
import { movieOpenings } from '../src/lib/tmdb';
import { openedIn, topTen } from '../src/lib/top';
import type { Entry, Mark, Marks } from '../src/lib/types';

let n = 0;
const entry = (id: number, title: string, rating: number, o: Partial<Entry> & { year?: number } = {}): Entry => {
  const { year = 2026, ...rest } = o;
  return { id: `e${++n}`, date: '2026-05-01', movie: { tmdbId: id, title, year }, rating, review: '', place: 'CGV 왕십리', seat: '', ticket: false, cover: false, createdAt: n, updatedAt: n, ...rest };
};
const mark = (id: number, title: string, rating: number, verdict: Mark['verdict'] = 'seen', year = 2026): Mark => ({ movie: { tmdbId: id, title, year }, verdict, rating, vote: 7, votes: 100, updatedAt: 1 });
const marks = (...list: Mark[]): Marks => Object.fromEntries(list.map((m) => [m.movie.tmdbId!, m]));
const in26 = (...ids: number[]) => new Map<number, number | null>(ids.map((id) => [id, 2026]));
const titles = (list: { movie: { title: string } }[]) => list.map((f) => f.movie.title);

describe('국내 개봉 연도', () => {
  const at = (country: string, kind: number, day: string) => ({ country, kind, day });

  it('영화제 상영은 빼고 국내 극장에 처음 걸린 해를 쓴다', () => {
    expect(openedIn([at('FR', 1, '2025-05-20'), at('KR', 1, '2025-09-19'), at('KR', 3, '2026-02-11'), at('KR', 4, '2026-04-01')])).toBe(2026);
    expect(openedIn([at('KR', 3, '2026-12-01'), at('KR', 3, '2024-12-01')])).toBe(2024);
  });
  it('극장에 걸리지 않았으면 처음 공개된 해를 쓴다', () => {
    expect(openedIn([at('US', 4, '2025-12-20'), at('KR', 4, '2026-01-07')])).toBe(2026);
  });
  it('오래된 영화가 뒤늦게 개봉하면 그해의 개봉작으로 치지 않는다', () => {
    expect(openedIn([at('JP', 3, '1998-06-01'), at('KR', 3, '2026-03-04')])).toBe(1998);
    expect(openedIn([at('JP', 3, '2023-06-01'), at('KR', 3, '2026-03-04')])).toBe(2026);
  });
  it('국내 개봉일을 모르면 모른다고 한다', () => {
    expect(openedIn([])).toBeNull();
    expect(openedIn([at('US', 3, '2026-03-04'), at('KR', 1, '2026-10-02')])).toBeNull();
  });
});

describe('개봉작 TOP 10', () => {
  it('별점순으로 놓고 별점이 같으면 가나다순으로 놓는다', () => {
    const list = [entry(1, '하얀 거짓말들', 4.5), entry(2, '검은 호수', 4), entry(3, '달의 뒷면', 5)];
    const top = topTen(list, marks(mark(4, '유리 도시', 4.5), mark(5, 'Umbrella', 4.5)), in26(1, 2, 3, 4, 5), 2026);
    expect(titles(top.films)).toEqual(['달의 뒷면', '유리 도시', '하얀 거짓말들', 'Umbrella', '검은 호수']);
  });
  it('별점 4.0 이상은 모두 후보로 놓고, 뺀 영화는 따로 모은다', () => {
    const list = [...'가나다라마바사아자차카타'].map((t, i) => entry(i + 1, t, i < 11 ? 4 : 3.5));
    const years = in26(...list.map((e) => e.movie.tmdbId!));
    expect(titles(topTen(list, {}, years, 2026).films).join('')).toBe('가나다라마바사아자차카');
    const less = topTen(list, {}, years, 2026, { leftOut: [9, 99] });
    expect(titles(less.films).join('')).toBe('가나다라마바사아차카');
    expect(titles(less.out)).toEqual(['자']);
  });
  it('4.0 이상이 열 편이 안 되면 열 번째에 들 수 있는 영화까지 후보로 놓는다', () => {
    const rated = [5, 4, 4, 3.5, 3.5, 3.5, 3.5, 3.5, 3, 3, 3, 2.5];
    const list = [...'가나다라마바사아자차카타'].map((t, i) => entry(i + 1, t, rated[i]!));
    const years = in26(...list.map((e) => e.movie.tmdbId!));
    expect(titles(topTen(list, {}, years, 2026).films).join('')).toBe('가나다라마바사아자차카');
    expect(titles(topTen(list.slice(7), {}, years, 2026).films).join('')).toBe('아자차카타');
  });
  it('내가 정한 순서는 그 해의 후보 안에서만 쓴다', () => {
    const list = [entry(1, '가', 5), entry(2, '나', 4.5), entry(3, '다', 4), entry(4, '라', 4)];
    const top = topTen(list, {}, in26(1, 2, 3, 4), 2026, { ranking: { 2026: [3, 9, 1, 2], 2025: [4] }, leftOut: [1] });
    expect(titles(top.ranked)).toEqual(['다', '나']);
    expect(titles(top.films)).toEqual(['나', '다', '라']);
    expect(topTen(list, {}, in26(1, 2, 3, 4), 2026).ranked).toEqual([]);
  });
  it('그해 개봉작 가운데 별점이 있는 본 영화만 넣는다', () => {
    const list = [entry(1, '올해 영화', 3), entry(2, '작년 영화', 5, { year: 2025 }), entry(3, '별점 없는 영화', 0), entry(4, '옛날 영화', 5, { year: 1998 }), entry(5, '내년 영화', 5)];
    const said = marks(mark(6, '작년에 만든 올해 영화', 4, 'seen', 2025), mark(7, '나중에 볼 영화', 0, 'later'));
    const years = new Map<number, number | null>([[1, 2026], [2, 2025], [5, 2027], [6, 2026]]);
    const top = topTen(list, said, years, 2026);
    expect(titles(top.films)).toEqual(['작년에 만든 올해 영화', '올해 영화']);
    // Nothing is asked about films that cannot be of this year.
    expect(top.unsure).toEqual([]);
    expect(titles(topTen(list, said, years, 2025).films)).toEqual(['작년 영화']);
  });
  it('다시 본 영화는 새 별점으로 한 번만 넣는다', () => {
    const list = [entry(1, '겨울 정원', 5, { date: '2026-01-02' }), entry(1, '겨울 정원', 3, { date: '2026-08-02' }), entry(2, '초록 우산', 4)];
    expect(topTen(list, {}, in26(1, 2), 2026).films.map((f) => [f.movie.title, f.stars])).toEqual([['초록 우산', 4], ['겨울 정원', 3]]);
  });
  it('개봉일을 모르면 처음 본 해로 보고, 집에서 봤으면 만든 해로 본다', () => {
    const list = [
      entry(1, '극장에서 본 영화', 4, { year: 2025, date: '2026-02-01' }),
      entry(1, '극장에서 본 영화', 4, { year: 2025, date: '2027-02-01' }),
      entry(2, '집에서 본 영화', 4, { year: 2025, place: '넷플릭스' }),
      entry(3, '본 곳을 적지 않은 영화', 3, { year: 2025, place: '' }),
    ];
    const unknown = new Map<number, number | null>([[1, null], [2, null], [3, null]]);
    expect(titles(topTen(list, {}, unknown, 2026).films)).toEqual(['극장에서 본 영화', '본 곳을 적지 않은 영화']);
    expect(titles(topTen(list, {}, unknown, 2025).films)).toEqual(['집에서 본 영화']);
    // The same goes for films that were not looked up yet.
    const early = topTen(list, {}, new Map(), 2026);
    expect([titles(early.films), early.unsure]).toEqual([['극장에서 본 영화', '본 곳을 적지 않은 영화'], [1, 2, 3]]);
  });
});

describe('개봉일 받아 오기', () => {
  afterEach(() => void vi.unstubAllGlobals());

  it('나라별 개봉일에서 국내 개봉 연도를 읽고, 모르는 영화는 비워 둔다', async () => {
    const day = (type: number, date: string) => ({ certification: '', note: '', type, release_date: `${date}T00:00:00.000Z` });
    const told: Record<string, unknown> = {
      '/movie/1/release_dates': { results: [{ iso_3166_1: 'US', release_dates: [day(3, '2025-12-25')] }, { iso_3166_1: 'KR', release_dates: [day(1, '2025-10-02'), day(3, '2026-01-01')] }] },
      '/movie/2/release_dates': { results: [{ iso_3166_1: 'US', release_dates: [day(3, '2026-01-01')] }] },
    };
    vi.stubGlobal('fetch', async (url: URL) => {
      const known = told[url.pathname.replace('/3', '')];
      return known ? new Response(JSON.stringify(known)) : new Response('', { status: 404 });
    });
    // Film 3 is gone from TMDB.
    expect([...(await movieOpenings([1, 2, 3], 'k', 2))].sort(([a], [b]) => a - b)).toEqual([[1, 2026], [2, null], [3, null]]);
  });
});
