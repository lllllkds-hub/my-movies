import { afterEach, describe, expect, it, vi } from 'vitest';
import { byDirector, crowd, expect as stars, learn, liking, starsGiven, suggest, type Film, type Source } from '../src/lib/suggest';
import { filmAndNext, filmsBy } from '../src/lib/tmdb';
import type { Entry, Mark, Marks } from '../src/lib/types';

const film = (id: number, vote = 7, genres: string[] = ['드라마'], votes = 1000): Film => ({ movie: { tmdbId: id, title: `영화 ${id}`, genres }, vote, votes });
const entry = (id: number, date: string, rating: number): Entry => ({
  id: `${id}-${date}`, date, movie: film(id).movie, rating, review: '', place: '', seat: '', ticket: false, cover: false, createdAt: 1, updatedAt: 1,
});
const mark = (id: number, verdict: Mark['verdict'], rating = 0): Mark => ({ ...film(id), verdict, rating, updatedAt: 1 });
const from = (key: string, over: number, liked: number, ...films: Film[]): Source => ({ key, over, liking: liked, films });

describe('내 별점', () => {
  it('여러 번 본 영화는 별점이 있는 마지막 기록을 따르고, 기록에 별점이 없으면 표시해 둔 별점을 쓴다', () => {
    const marks: Marks = { 1: mark(1, 'seen', 2), 2: mark(2, 'seen', 3.5), 3: mark(3, 'later'), 4: mark(4, 'no'), 5: mark(5, 'seen') };
    const given = starsGiven([entry(1, '2026-05-01', 4), entry(1, '2026-01-01', 5), entry(1, '2026-09-01', 0), entry(2, '2026-02-02', 0)], marks);
    expect([...given].map(([id, g]) => [id, g.stars])).toEqual([[1, 4], [2, 3.5], [5, 0]]);
  });
});

describe('취향 비교', () => {
  it('표가 적은 영화의 평점은 보통에 가깝게 본다', () => {
    expect(crowd(film(1, 10, [], 3))).toBeLessThan(3.5);
    expect(crowd(film(1, 8, [], 20000))).toBeCloseTo(4, 1);
  });

  it('이용자보다 별을 더 준 장르와 덜 준 장르를 알아낸다', () => {
    const t = learn([
      ...[1, 2, 3, 4, 5, 6].map((i) => ({ film: film(i, 7, ['로맨스']), stars: 5 })),
      ...[11, 12, 13, 14, 15, 16].map((i) => ({ film: film(i, 7, ['공포']), stars: 2 })),
    ]);
    expect(t.lean.get('로맨스')!).toBeGreaterThan(0.4);
    expect(t.lean.get('공포')!).toBeLessThan(-0.4);
    expect(stars(t, film(99, 7, ['로맨스']))).toBeGreaterThan(stars(t, film(98, 7, ['공포'])) + 0.8);
  });

  it('별점이 하나도 없으면 이용자 평점을 따른다', () => {
    const t = learn([]);
    expect(t.mine).toBeCloseTo(3.5);
    expect(stars(t, film(1, 8.5))).toBeGreaterThan(stars(t, film(2, 5.5)));
    expect(liking(t, 5)).toBe(1);
    expect(liking(t, 1)).toBe(0);
  });
});

describe('추천 순서', () => {
  const t = learn([1, 2, 3, 4].map((i) => ({ film: film(i), stars: 4 })));

  it('이미 아는 영화는 나오지 않고, 좋아한 영화 곁의 영화가 먼저다', () => {
    const list = suggest(t, [from('m1', 1, 1, film(1), film(20), film(21)), from('best', 0, 0, film(30), film(31))], new Set([1, 31]));
    expect(list.map((s) => s.movie.tmdbId)).toEqual([20, 21, 30]);
    expect(list[0]!.because.map((s) => s.key)).toEqual(['m1']);
    expect(list[2]!.because).toEqual([]);
  });

  it('싫어한 영화 곁의 영화는 예상 별점이 내려가고, 추천한 까닭이 되지 않는다', () => {
    const [good, bad] = suggest(t, [from('m1', 1, 1, film(20)), from('m2', -2, 0, film(21))], new Set());
    expect(good!.movie.tmdbId).toBe(20);
    expect(bad!.guess).toBeLessThan(good!.guess);
    expect(bad!.because).toEqual([]);
  });

  it('여러 영화가 함께 가리키면 더 앞에 오고, 까닭은 강한 것부터다', () => {
    const [first] = suggest(t, [from('m1', 0.5, 0.7, film(20), film(21)), from('m2', 0.5, 1, film(21))], new Set());
    expect(first!.movie.tmdbId).toBe(21);
    expect(first!.because.map((s) => s.key)).toEqual(['m2', 'm1']);
  });

  it('예상 별점은 0.5점과 5점 사이다', () => {
    const all = suggest(t, [from('m1', 9, 1, ...Array.from({ length: 5 }, (_, i) => film(40 + i, 9.9))), from('m2', -9, 0, film(50, 1))], new Set());
    expect(all.every((s) => s.guess >= 0.5 && s.guess <= 5)).toBe(true);
  });
});

describe('감독', () => {
  const mine = (...list: [id: number, stars: number][]) => new Map(list.map(([id, n]) => [id, { film: film(id), movie: film(id).movie, stars: n }]));
  const usual = learn([1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ film: film(i), stars: i % 2 ? 4 : 3 })));

  it('같은 감독의 영화에 준 별점만큼 나머지 영화의 예상 별점이 오르내리고, 본 영화가 많을수록 크게 바뀐다', () => {
    const guess = (...list: [number, number][]) => {
      const s = byDirector(usual, 9, '문하경', [...list.map(([id]) => film(id)), film(90)], mine(...list))!;
      return suggest(usual, [s], new Set(list.map(([id]) => id)))[0]!.guess - stars(usual, film(90));
    };
    expect(guess([1, 5])).toBeGreaterThan(0.2);
    expect(guess([1, 5], [2, 5], [3, 5], [4, 5])).toBeGreaterThan(guess([1, 5]) * 1.8);
    expect(guess([1, 1], [2, 1.5])).toBeLessThan(-0.5);
  });

  it('별점을 준 영화가 없는 감독은 보지 않는다', () => {
    expect(byDirector(usual, 9, '문하경', [film(1), film(2)], mine([5, 4]))).toBeNull();
  });

  it('목록의 앞뒤에 상관없이 똑같이 반영하고, 좋아하는 감독을 첫 번째 까닭으로 든다', () => {
    const s = byDirector(usual, 9, '문하경', Array.from({ length: 30 }, (_, i) => film(60 + i)), mine([60, 4.5], [61, 5]))!;
    expect(s).toMatchObject({ key: 'd9', stars: 4.75, director: { name: '문하경', mine: [{ tmdbId: 61 }, { tmdbId: 60 }] } });
    const list = suggest(usual, [from('m1', 0, 1, film(89)), s], new Set([60, 61]));
    expect(new Set(list.map((x) => x.guess.toFixed(6))).size).toBe(1);
    expect(list[0]!.movie.tmdbId).toBe(89);
    expect(list[0]!.because.map((x) => x.key)).toEqual(['d9', 'm1']);
  });

  it('감독이 둘인 영화는 두 사람의 별점을 나눠 반영한다', () => {
    const [a, b] = [1, 2].map((id) => byDirector(usual, id, `감독 ${id}`, [film(70), film(80)], mine([70, 5]))!);
    const one = suggest(usual, [a!], new Set([70]))[0]!.guess;
    expect(suggest(usual, [a!, b!], new Set([70]))[0]!.guess).toBeCloseTo(one);
  });

  it('별점을 많이 준 것부터 추천한 까닭으로 들고, 내 평균보다 덜 준 것은 들지 않는다', () => {
    const by = (n: number) => byDirector(usual, 9, '문하경', [film(70), film(80)], mine([70, n]))!;
    const why = (...sources: Source[]) => suggest(usual, sources, new Set([70]))[0]!.because.map((x) => x.key);
    expect(why(by(3), from('m1', 0, 0.4, film(80)))).toEqual([]);
    expect(why(by(3.5), from('m1', 0, 0.9, film(80)))).toEqual(['m1', 'd9']);
    expect(why(by(4.5), from('m1', 0, 0.9, film(80)))).toEqual(['d9', 'm1']);
  });
});

describe('TMDB에서 감독 찾기', () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (body: unknown) => {
    const asked: URL[] = [];
    vi.stubGlobal('fetch', async (url: URL) => (asked.push(url), new Response(JSON.stringify(body))));
    return asked;
  };
  const raw = (id: number, votes: number, more = {}) => ({
    id, title: `영화 ${id}`, original_title: `영화 ${id}`, release_date: '2020-01-01', poster_path: null, genre_ids: [18], vote_average: 7, vote_count: votes, ...more,
  });

  it('감독한 영화만 알려진 것부터 가져오고, 다른 이름에서 한글 이름을 찾는다', async () => {
    const asked = answer({
      id: 7, name: 'Mara Voss', also_known_as: ['Mara V.', '마라 보스'],
      movie_credits: {
        cast: [raw(1, 900)],
        crew: [
          { ...raw(2, 50), job: 'Director' }, { ...raw(3, 800), job: 'Producer' }, { ...raw(4, 700), job: 'Director' },
          { ...raw(5, 3), job: 'Director' }, { ...raw(6, 90, { release_date: '2999-01-01' }), job: 'Director' }, { ...raw(8, 90, { adult: true }), job: 'Director' },
        ],
      },
    });
    const { name, films } = await filmsBy(7, 'k', { 18: '드라마' });
    expect(name).toBe('마라 보스');
    expect(films.map((f) => f.movie.tmdbId)).toEqual([4, 2]);
    expect(films[0]).toMatchObject({ vote: 7, votes: 700, movie: { genres: ['드라마'], year: 2020 } });
    expect(asked.map((u) => `${u.pathname} ${u.searchParams.get('append_to_response')}`)).toEqual(['/3/person/7 movie_credits']);
  });

  it('영화를 물을 때 감독의 번호도 함께 받는다', async () => {
    answer({ ...raw(10, 500), runtime: 100, genres: [], credits: { crew: [{ id: 7, name: '가', job: 'Director' }, { id: 8, name: '나', job: 'Writer' }, { id: 9, name: '다', job: 'Director' }] }, recommendations: { results: [raw(11, 60)] } });
    const { film: f, next, by } = await filmAndNext(10, 'k', {});
    expect(by).toEqual([7, 9]);
    expect(f.movie.director).toBe('가, 다');
    expect(next.map((x) => x.movie.tmdbId)).toEqual([11]);
  });
});
