import { describe, expect, it } from 'vitest';
import { crowd, expect as stars, learn, liking, starsGiven, suggest, type Film, type Source } from '../src/lib/suggest';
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
