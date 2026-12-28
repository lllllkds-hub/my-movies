import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DeviceRepo } from '../src/data/device';
import { mergeInto, type Snapshot } from '../src/data/repo';
import { makeBackup, readBackup } from '../src/lib/backup';
import { moviePosters, posterUrl, respell } from '../src/lib/tmdb';
import type { Entry } from '../src/lib/types';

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
        settings: {},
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

describe('백업', () => {
  it('저장했다가 불러오면 사진까지 그대로다', async () => {
    const all = [entry('a', { ticket: true, cover: true }), entry('b')];
    const file = await makeBackup(all, async (id) => jpg(id));
    const back = readBackup(await file.text());
    expect(back.entries).toEqual(all);
    expect(back.skipped).toBe(0);
    expect([...back.photos.keys()]).toEqual(['a-ticket', 'a-cover']);
    expect(await back.photos.get('a-cover')!.text()).toBe('a-cover');
  });

  it('다른 파일이나 손상된 파일은 받지 않는다', () => {
    expect(() => readBackup('안녕')).toThrow('백업 파일이 아니거나');
    expect(() => readBackup('{"app":"other","entries":[]}')).toThrow('이 앱에서 만든');
    expect(() => readBackup('{"app":"my-movies","version":2,"entries":[]}')).toThrow('더 새로운 버전');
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
