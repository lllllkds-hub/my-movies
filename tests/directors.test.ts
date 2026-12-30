import { afterEach, describe, expect, it, vi } from 'vitest';
import { byStars, directed, directorNames } from '../src/lib/directors';
import { recap } from '../src/lib/recap';
import { inYear } from '../src/lib/stats';
import { starsGiven } from '../src/lib/suggest';
import { movieDirectors } from '../src/lib/tmdb';
import type { Actor, Entry, Mark, Marks } from '../src/lib/types';

let n = 0;
const entry = (date: string, id: number, rating = 0, director?: string): Entry => ({
  id: `e${++n}`, date, movie: { tmdbId: id, title: `영화 ${id}`, year: 2000 + id, ...(director && { director }) }, rating, review: '', place: '', seat: '',
  ticket: false, cover: false, createdAt: n, updatedAt: n,
});
const mark = (id: number, rating: number, verdict: Mark['verdict'] = 'seen'): Mark => ({
  movie: { tmdbId: id, title: `영화 ${id}`, year: 2000 + id }, verdict, rating, vote: 7, votes: 100, updatedAt: 1,
});
const marks = (...list: Mark[]): Marks => Object.fromEntries(list.map((m) => [m.movie.tmdbId!, m]));
const [han, seo, moon]: [Actor, Actor, Actor] = [{ id: 1, name: '한유담' }, { id: 2, name: '서도건' }, { id: 3, name: '문하경' }];
const by = new Map([[1, [han]], [2, [han]], [3, [han, seo]], [4, [seo]], [5, [moon]], [6, [moon]]]);
const lines = (list: ReturnType<typeof directed>) => list.map((d) => [d.director.name, d.films.length, d.average]);

describe('감독별 편수와 평균 별점', () => {
  const entries = [entry('2025-03-01', 1, 2), entry('2026-01-01', 1, 5), entry('2026-02-01', 2, 4), entry('2026-03-01', 3), entry('2026-04-01', 9, 5)];
  const said = marks(mark(3, 3), mark(4, 5), mark(5, 5), mark(6, 0), mark(8, 1), mark(2, 1));

  it('달력에 없는 본 영화까지 세고, 다시 본 영화는 새 별점으로 한 번만 센다', () => {
    // Film 1 counts once with the newer 5 stars, film 2 with the stars of its record, film 3 with those of its mark.
    expect(lines(directed(starsGiven(entries, said), by))).toEqual([['한유담', 3, 4], ['문하경', 2, 5], ['서도건', 2, 4]]);
  });
  it('별점이 없는 영화는 편수에만 넣는다', () => {
    const [me] = directed(starsGiven([], marks(mark(5, 4), mark(6, 0))), by);
    expect([me!.films.length, me!.average]).toEqual([2, 4]);
    expect(directed(starsGiven([], marks(mark(6, 0))), by)[0]!.average).toBe(0);
  });
  it('안 봤거나 관심 없는 영화는 세지 않는다', () => {
    expect(directed(starsGiven([], marks(mark(1, 0, 'later'), mark(2, 0, 'no'))), by)).toEqual([]);
  });
  it('한 해만 세면 그해 기록의 별점만 쓴다', () => {
    expect(lines(directed(starsGiven(inYear(entries, 2025), {}), by))).toEqual([['한유담', 1, 2]]);
  });
  it('별점 순서에서 평균이 같으면 많이 본 감독이 앞에 온다', () => {
    expect([...directed(starsGiven(entries, said), by)].sort(byStars).map((d) => d.director.name)).toEqual(['문하경', '한유담', '서도건']);
  });
  it('감독의 영화는 별점이 높은 것부터 늘어놓는다', () => {
    expect(directed(starsGiven(entries, said), by)[0]!.films.map((f) => f.movie.tmdbId)).toEqual([1, 2, 3]);
  });
});

describe('감독 이름', () => {
  it('찾아 둔 한글 이름을 기록과 리캡에 똑같이 쓴다', () => {
    const list = [entry('2026-01-01', 1, 4, 'Han Yudam'), entry('2026-02-01', 2, 4, 'Han Yudam'), entry('2026-03-01', 7, 4, 'Bo Lind, Ann Lee')];
    expect(directorNames(list[0]!.movie, by)).toEqual(['한유담']);
    expect(directorNames(list[2]!.movie, by)).toEqual(['Bo Lind', 'Ann Lee']);
    expect(recap(list, 2026, '2026-12-30', by).director).toEqual({ name: '한유담', count: 2 });
    expect(recap(list, 2026, '2026-12-30').director).toEqual({ name: 'Han Yudam', count: 2 });
  });
});

describe('감독 받아 오기', () => {
  afterEach(() => void vi.unstubAllGlobals());

  it('감독만 고르고, 한글 이름은 모르는 사람만 물어본다', async () => {
    const asked: string[] = [];
    const crew = (id: number, name: string, job = 'Director', photo: string | null = null) => ({ id, name, job, profile_path: photo });
    const told: Record<string, unknown> = {
      '/movie/1/credits': { cast: [], crew: [crew(7, '한유담', 'Director', '/h.jpg'), crew(7, '한유담', 'Writer'), crew(5, 'Cy', 'Producer')] },
      '/movie/2/credits': { cast: [], crew: [crew(8, 'Ann Lee'), crew(9, 'Bo Lind'), crew(8, 'Ann Lee')] },
      '/movie/4/credits': { cast: [], crew: [crew(5, 'Cy', 'Producer')] },
      '/person/8': { also_known_as: ['앤 리'] },
    };
    vi.stubGlobal('fetch', async (url: URL) => {
      const path = url.pathname.replace('/3', '');
      asked.push(path);
      return told[path] ? new Response(JSON.stringify(told[path])) : new Response('', { status: 404 });
    });
    const found = await movieDirectors([1, 2, 3, 4], 'k', new Map([[9, '보 린드']]), 2);
    // Film 3 is gone from TMDB, and nobody is known for film 4.
    expect([...found].sort(([a], [b]) => a - b)).toEqual([
      [1, [{ id: 7, name: '한유담', photo: '/h.jpg' }]],
      [2, [{ id: 8, name: '앤 리' }, { id: 9, name: '보 린드' }]],
    ]);
    expect(asked.filter((p) => p.startsWith('/person'))).toEqual(['/person/8']);
  });
  it('너무 자주 물었다고 하면 기다렸다가 다시 묻는다', async () => {
    vi.useFakeTimers();
    let times = 0;
    vi.stubGlobal('fetch', async () => (++times === 1 ? new Response('', { status: 429 }) : new Response(JSON.stringify({ crew: [{ id: 7, name: '한유담', job: 'Director', profile_path: null }] }))));
    const found = movieDirectors([1], 'k', new Map(), 2);
    await vi.advanceTimersByTimeAsync(1600);
    expect([...(await found)]).toEqual([[1, [{ id: 7, name: '한유담' }]]]);
    expect(times).toBe(2);
    vi.useRealTimers();
  });
});
