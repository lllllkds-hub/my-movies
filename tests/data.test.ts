import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DeviceRepo } from '../src/data/device';
import { mergeInto, newerMarks, type Snapshot } from '../src/data/repo';
import { makeBackup, readBackup } from '../src/lib/backup';
import { movieCast, moviePosters, posterUrl, respell } from '../src/lib/tmdb';
import type { Entry, Mark } from '../src/lib/types';

const entry = (id: string, o: Partial<Entry> = {}): Entry => ({
  id,
  date: '2026-12-24',
  movie: { tmdbId: 1, title: '고래의 시간', runtime: 128, poster: '/a1_B-c.jpg' },
  rating: 4.5,
  review: '큰 화면으로 보길 잘했다',
  place: 'CGV 왕십리',
  seat: '5관 H12',
  ticket: false,
  cover: false,
  createdAt: 1,
  updatedAt: 1,
  ...o,
});
const mark = (id: number, o: Partial<Mark> = {}): Mark => ({
  movie: { tmdbId: id, title: '유리 도시', year: 2024, genres: ['SF', '스릴러'], poster: '/c3.jpg' },
  verdict: 'later',
  rating: 0,
  vote: 7.4,
  votes: 812,
  updatedAt: 5,
  ...o,
});
const jpg = (text: string) => new Blob([text], { type: 'image/jpeg' });

// makeBackup reads images with FileReader, which Node does not have.
globalThis.FileReader ??= class {
  result = '';
  onload: (() => void) | null = null;
  readAsDataURL(b: Blob) {
    void b.arrayBuffer().then((a) => {
      this.result = `data:${b.type};base64,${Buffer.from(a).toString('base64')}`;
      this.onload?.();
    });
  }
} as unknown as typeof FileReader;

describe('기기 저장', () => {
  const repo = new DeviceRepo();
  beforeEach(() => repo.clear());

  it('저장, 수정, 삭제가 바로 알려지고 사진도 함께 지워진다', async () => {
    const seen: Snapshot[] = [];
    const stop = repo.watch((s) => seen.push(s), (e) => { throw e; });
    await repo.save([entry('a', { ticket: true })], { 'a-ticket': jpg('표') });
    await repo.save([entry('a', { ticket: true, rating: 2, updatedAt: 2 })]);
    expect(seen.at(-1)!.entries).toEqual([entry('a', { ticket: true, rating: 2, updatedAt: 2 })]);
    expect(await (await repo.photo('a-ticket'))!.text()).toBe('표');
    await repo.remove(entry('a'));
    expect(seen.at(-1)!.entries).toEqual([]);
    expect(await repo.photo('a-ticket')).toBeNull();
    stop();
  });

  it('합칠 때는 새로 고친 쪽이 남고, 이미 있는 기록은 건드리지 않는다', async () => {
    const have = [entry('a', { rating: 5, updatedAt: 9 }), entry('b', { rating: 1, updatedAt: 1 })];
    await repo.save(have);
    const n = await mergeInto(
      {
        entries: [entry('a', { rating: 2, updatedAt: 3 }), entry('b', { rating: 3, updatedAt: 4, cover: true }), entry('c')],
        photo: async (id) => jpg(id),
      },
      repo,
      have,
    );
    expect(n).toBe(2);
    const { entries } = await repo.read();
    expect(Object.fromEntries(entries.map((e) => [e.id, e.rating]))).toEqual({ a: 5, b: 3, c: 4.5 });
    expect(await (await repo.photo('b-cover'))!.text()).toBe('b-cover');
  });
});

describe('추천에서 고른 영화', () => {
  const repo = new DeviceRepo();
  beforeEach(() => repo.clear());

  it('영화마다 따로 저장하고 지우며, 기록과 설정은 그대로 둔다', async () => {
    const seen: Snapshot[] = [];
    repo.watch((s) => seen.push(s), (e) => { throw e; });
    await repo.saveSettings({ tmdbKey: 'k' });
    await repo.save([entry('a')]);
    await repo.saveMarks({ 7: mark(7), 8: mark(8) });
    await repo.saveMarks({ 7: null, 9: mark(9, { verdict: 'seen', rating: 4.5 }) });
    expect(seen.at(-1)).toEqual({ entries: [entry('a')], settings: { tmdbKey: 'k' }, marks: { 8: mark(8), 9: mark(9, { verdict: 'seen', rating: 4.5 }) } });
    await repo.clear();
    expect((await repo.read()).marks).toEqual({});
  });

  it('두 곳을 합칠 때는 나중에 고른 쪽만 옮긴다', () => {
    const here = { 1: mark(1, { updatedAt: 5 }), 2: mark(2, { updatedAt: 5 }), 3: mark(3) };
    const there = { 1: mark(1, { verdict: 'no', updatedAt: 9 }), 2: mark(2, { verdict: 'no', updatedAt: 1 }) };
    expect(Object.keys(newerMarks(here, there))).toEqual(['2', '3']);
  });
});

describe('백업', () => {
  it('저장했다가 불러오면 사진까지 그대로다', async () => {
    const all = [entry('a', { ticket: true, cover: true }), entry('b')];
    const marks = { 7: mark(7), 9: mark(9, { verdict: 'seen', rating: 4.5 }) };
    const file = await makeBackup(all, async (id) => jpg(id), marks);
    const back = readBackup(await file.text());
    expect(back.entries).toEqual(all);
    expect(back.marks).toEqual(marks);
    expect(back.skipped).toBe(0);
    expect([...back.photos.keys()]).toEqual(['a-ticket', 'a-cover']);
    expect(await back.photos.get('a-cover')!.text()).toBe('a-cover');
  });

  it('다른 파일이나 손상된 파일은 받지 않는다', () => {
    expect(() => readBackup('안녕')).toThrow('백업 파일이 아니거나');
    expect(() => readBackup('{"app":"other","entries":[]}')).toThrow('이 앱에서 만든');
    expect(() => readBackup('{"app":"my-movies","version":2,"entries":[]}')).toThrow('더 새로운 버전');
  });

  it('추천이 생기기 전의 파일도 읽고, 이상한 표시는 뺀다', () => {
    expect(readBackup('{"app":"my-movies","version":1,"entries":[]}').marks).toEqual({});
    const marks = { 7: mark(7), 8: { verdict: 'later' }, 9: mark(9, { verdict: 'maybe' as Mark['verdict'] }), 10: mark(10, { rating: 99 }) };
    const back = readBackup(JSON.stringify({ app: 'my-movies', version: 1, entries: [], marks }));
    expect(back.marks).toEqual({ 7: mark(7), 10: mark(10, { rating: 5 }) });
  });

  it('이상한 값은 걸러 내고 나머지만 불러온다', () => {
    const raw = {
      app: 'my-movies',
      version: 1,
      entries: [
        { ...entry('a'), rating: 99, movie: { title: '가', poster: 'https://example.com/spy.png', runtime: 'x' }, ticket: true, extra: 1 },
        { ...entry('b'), date: '2026-02-30' },
        { ...entry('c'), movie: {} },
        null,
      ],
      photos: { 'a-ticket': 'data:text/html;base64,PGI+' },
    };
    const back = readBackup(JSON.stringify(raw));
    expect(back.skipped).toBe(3);
    expect(back.entries).toEqual([entry('a', { rating: 5, movie: { tmdbId: null, title: '가' } })]);
    expect(back.photos.size).toBe(0);
  });
});

describe('영화 검색', () => {
  it('찾지 못하면 다른 표기로 다시 찾는다', () => {
    expect(respell('범죄도시4')).toContain('범죄도시 4');
    expect(respell('듄: 파트2')).toEqual(expect.arrayContaining(['듄']));
    expect(respell('파묘')).toEqual([]);
  });
  it('포스터 주소는 TMDB 파일 이름일 때만 TMDB로 간다', () => {
    expect(posterUrl('/abc_1-2.jpg')).toBe('https://image.tmdb.org/t/p/w342/abc_1-2.jpg');
    expect(posterUrl('/src/posters/a.webp')).toBe('/src/posters/a.webp');
    expect(posterUrl(undefined)).toBeNull();
  });
  it('asks for the posters in every language and puts the Korean ones first', async () => {
    const asked: string[] = [];
    const list = [['/en.jpg', 'en'], ['/ko1.jpg', 'ko'], ['/plain.jpg', null], ['/zh.jpg', 'zh'], ['/ko2.jpg', 'ko']].map(([file_path, iso_639_1]) => ({ file_path, iso_639_1 }));
    vi.stubGlobal('fetch', async (url: URL) => (asked.push(String(url)), new Response(JSON.stringify({ posters: list }))));
    expect(await moviePosters(843, 'k')).toEqual(['/ko1.jpg', '/ko2.jpg', '/plain.jpg', '/en.jpg', '/zh.jpg']);
    expect(asked).toEqual(['https://api.themoviedb.org/3/movie/843/images?api_key=k']);
    vi.unstubAllGlobals();
  });
});

describe('출연 배우 받아 오기', () => {
  it('한글 이름이 없는 배우만 다시 물어 한글 이름으로 바꾼다', async () => {
    const asked: string[] = [];
    const people: Record<string, unknown> = {
      '/movie/1/credits': { cast: [{ id: 7, name: '박하늘', profile_path: '/p.jpg' }, { id: 8, name: 'Ann Lee', profile_path: null }, { id: 7, name: '박하늘', profile_path: '/p.jpg' }] },
      '/movie/2/credits': { cast: [{ id: 8, name: 'Ann Lee', profile_path: null }, { id: 9, name: 'Bo', profile_path: null }] },
      '/person/8': { also_known_as: ['Анн Ли', '이안나', '앤 리'] },
      '/person/9': { also_known_as: [] },
    };
    vi.stubGlobal('fetch', async (url: URL) => {
      const path = url.pathname.replace('/3', '');
      asked.push(path);
      return people[path] ? new Response(JSON.stringify(people[path])) : new Response('', { status: 404 });
    });
    const names = new Map<number, string>();
    const casts = await movieCast([1, 2, 3], 'k', names, 8);
    expect([...casts]).toEqual([
      [1, [{ id: 7, name: '박하늘', photo: '/p.jpg' }, { id: 8, name: '앤 리' }]],
      [2, [{ id: 8, name: '앤 리' }, { id: 9, name: 'Bo' }]],
    ]);
    expect(asked.filter((p) => p.startsWith('/person')).sort()).toEqual(['/person/8', '/person/9']);
    await movieCast([2], 'k', names, 8);
    expect(asked.filter((p) => p.startsWith('/person'))).toHaveLength(2);
    vi.unstubAllGlobals();
  });
  it('배우만 채우고 그 사이 바뀐 내용이나 지운 기록은 건드리지 않는다', async () => {
    const repo = new DeviceRepo();
    await repo.save([entry('cast1', { review: '그대로' })]);
    await repo.addCasts([{ id: 'cast1', cast: [{ id: 7, name: '박하늘' }] }, { id: 'gone', cast: [] }]);
    const { entries } = await repo.read();
    expect(entries.find((e) => e.id === 'cast1')).toMatchObject({ review: '그대로', updatedAt: entry('cast1').updatedAt, movie: { cast: [{ id: 7, name: '박하늘' }] } });
    expect(entries.some((e) => e.id === 'gone')).toBe(false);
  });
});
