import { describe, expect, it } from 'vitest';
import type { Film } from '../src/lib/suggest';
import type { Entry, Marks } from '../src/lib/types';
import { findRated, known, readRated, review, type Rated, type Search } from '../src/lib/watcha';

const film = (id: number, title: string, votes = 100, original?: string): Film => ({ movie: { tmdbId: id, title, ...(original && { original }) }, vote: 7, votes });
const entry = (id: string, date: string, title: string, rating: number, tmdbId: number | null = null): Entry => ({
  id, date, movie: { tmdbId, title }, rating, review: '', place: '', seat: '', ticket: false, cover: false, createdAt: 1, updatedAt: 1,
});
const rated = (title: string, ...stars: number[]): Rated => ({ title, stars });
/** A search that knows these films, a few to a page. */
const among = (films: Film[], size = 20): Search & { asked: string[] } => {
  const asked: string[] = [];
  const search: Search = async (q, page) => {
    asked.push(`${q}#${page}`);
    const hits = films.filter((f) => f.movie.title.replace(/\s/g, '').includes(q.replace(/\s/g, '')));
    return { films: hits.slice((page - 1) * size, page * size), more: hits.length > page * size };
  };
  return Object.assign(search, { asked });
};

describe('복사한 목록 읽기', () => {
  it('제목과 그 아래 줄의 별점을 짝짓는다', () => {
    expect(readRated('\n고래의 시간\n평가함 ★ 5.0\n\n겨울 정원\n평가함 ★ 0.5\n\n유리 도시 2\n평가함 ★ 3.0')).toEqual([
      rated('고래의 시간', 5), rated('겨울 정원', 0.5), rated('유리 도시 2', 3),
    ]);
  });

  it('화면의 다른 글자, 윈도 줄바꿈, 한 줄로 붙은 모양도 읽는다', () => {
    const text = ['왓챠피디아', '영화', '평가', '전체 2,043', '고래의 시간', '2019 ・ 한국', '평가함 ★ 4.5', '심야 버스 ★ 4', '1999', '평가함', '★ 3.5', '더보기'].join('\r\n');
    expect(readRated(text)).toEqual([rated('고래의 시간', 4.5), rated('심야 버스', 4), rated('1999', 3.5)]);
  });

  it('평균과 예상 별점은 내 별점이 아니다', () => {
    expect(readRated('고래의 시간\n평균 ★ 3.9\n평가함 ★ 4.0\n겨울 정원\n예상 ★ 4.1\n심야 버스\n평균 ★ 3.2 평가함 ★ 2.5')).toEqual([rated('고래의 시간', 4), rated('심야 버스', 2.5)]);
  });

  it('같은 제목은 하나로 모으고, 별점이 다르면 둘 다 남긴다', () => {
    expect(readRated('쌍둥이\n★ 4.0\n쌍둥이\n★ 4.0\n밤손님\n★ 1.5\n밤 손님\n★ 3.0')).toEqual([rated('쌍둥이', 4), rated('밤손님', 1.5, 3)]);
  });

  it('별점이 없는 글에서는 아무것도 읽지 않는다', () => {
    expect(readRated('안녕하세요\n오늘 본 영화')).toEqual([]);
    expect(readRated('고래의 시간\n★ 0.0\n가\n★ 9.5')).toEqual([]);
  });
});

describe('제목으로 영화 찾기', () => {
  it('제목이 같은 영화 가운데 가장 알려진 것을 고르고, 제목만 비슷한 영화는 고르지 않는다', async () => {
    const search = among([film(1, '유리 도시: 귀환', 9000), film(2, '유리 도시', 40), film(3, '유리도시', 700)]);
    expect((await findRated(rated('유리 도시', 4), search)).map((f) => f.movie.tmdbId)).toEqual([3]);
    expect(await findRated(rated('유리 도시 2', 4), search)).toEqual([]);
    expect(await findRated(rated('유리 도시: 귀', 4), search)).toEqual([]);
  });

  it('별점이 둘이면 이름이 같은 영화를 둘 찾는다', async () => {
    const search = among([film(1, '쌍둥이', 40), film(2, '쌍둥이', 700), film(3, '쌍둥이', 5)]);
    expect((await findRated(rated('쌍둥이', 4, 3), search)).map((f) => f.movie.tmdbId)).toEqual([2, 1]);
  });

  it('제목이 같은 영화가 목록에 두 편이면 별점이 같아도 두 편을 찾는다', async () => {
    const two = among([film(1, '쌍둥이', 500), film(2, '쌍둥이', 90), film(3, '쌍둥이', 10)]);
    expect((await findRated(rated('쌍둥이', 4, 4), two)).map((f) => f.movie.tmdbId)).toEqual([1, 2]);
  });

  it('짧은 제목은 뒤쪽까지 찾아보고, 긴 제목은 첫 쪽에서 끝낸다', async () => {
    const many = Array.from({ length: 30 }, (_, i) => film(100 + i, `별 ${'가나다라마바사아자차'[i % 10]}${i}`, 900));
    const short = among([...many, film(1, '별', 800)]);
    expect((await findRated(rated('별', 5), short)).map((f) => f.movie.tmdbId)).toEqual([1]);
    expect(short.asked).toEqual(['별#1', '별#2']);
  });

  it('띄어쓰기가 다르면 바꿔서 다시 찾는다', async () => {
    const strict: Search = async (q) => ({ films: q === '유리 도시 2' ? [film(1, '유리 도시 2')] : [], more: false });
    expect((await findRated(rated('유리 도시2', 5), strict)).map((f) => f.movie.tmdbId)).toEqual([1]);
  });
});

describe('별표 없이 복사된 목록', () => {
  it('제목 아래에 숫자만 있어도 읽고, 포스터에 붙은 숫자와 빈 줄은 건너뛴다', () => {
    const text = '평가\n\n+2\n고래의 시간\n4.5\n\n \n\n+3\n심야 버스\n3.0\n\u00a0\n1999\n0.5\n\n+4\n겨울 정원\n5.0\n';
    expect(readRated(text)).toEqual([rated('고래의 시간', 4.5), rated('심야 버스', 3), rated('1999', 0.5), rated('겨울 정원', 5)]);
  });

  it('한 줄로 정리한 목록도 읽고, 숫자로 끝나는 제목을 별점과 가려낸다', () => {
    const text = '고래의 시간 4.5\n겨울 정원  3.0\n유리 도시 2 2.0\n심야 버스\n+3\n1.5\n달나라 2.0\n3.5\n달나라 3.0\n평가함 ★ 4.0';
    expect(readRated(text)).toEqual([
      rated('고래의 시간', 4.5), rated('겨울 정원', 3), rated('유리 도시 2', 2), rated('심야 버스', 1.5), rated('달나라 2.0', 3.5), rated('달나라 3.0', 4),
    ]);
  });

  it('별점이 아닌 숫자는 읽지 않는다', () => {
    expect(readRated('별점 평균 3.7\n평가 606\n버전 5.5\n0.0')).toEqual([]);
  });

  it('제목이 같은 영화는 별점이 같아도 두 편으로 세고, 목록을 두 번 붙여 넣으면 한 번만 센다', () => {
    const text = '쌍둥이 4.0\n고래의 시간 4.5\n겨울 정원 3.0\n쌍둥이! 4.0\n심야 버스 2.0\n';
    const once = [rated('쌍둥이', 4, 4), rated('고래의 시간', 4.5), rated('겨울 정원', 3), rated('심야 버스', 2)];
    expect(readRated(text)).toEqual(once);
    expect(readRated(text + text)).toEqual([rated('쌍둥이', 4), ...once.slice(1)]);
  });
});

describe('바뀌는 내용', () => {
  const entries = [
    entry('a', '2026-05-01', '고래의 시간', 4, 1), entry('b', '2026-01-01', '고래의 시간', 4, 1), entry('c', '2025-01-01', '고래의 시간', 2, 1),
    entry('d', '2026-03-03', '겨울 정원', 3.5), entry('e', '2026-03-04', 'Night Bus', 0, 5), entry('f', '2026-03-05', '쌍둥이', 3, 6), entry('g', '2026-03-06', '등대지기 특별판', 2, 7),
  ];

  it('기록에 있는 제목은 찾지 않고, 전에 표시한 영화도 다시 찾지 않는다', () => {
    const marks: Marks = { 9: { ...film(9, '유리 도시'), verdict: 'later', rating: 0, updatedAt: 1 } };
    const list = [rated('고래의 시간', 5), rated('유리 도시', 4), rated('심야 버스', 3), rated('등대지기', 4)];
    const { found, ask } = known(list, entries, marks);
    expect(ask.map((r) => r.title)).toEqual(['심야 버스']);
    expect([...found.values()].flat().map((f) => f.movie.tmdbId)).toEqual([9]);
  });

  it('별점이 다른 기록만 바꾸고, 예전에 다른 별점을 준 기록은 꺼 둔다', () => {
    const list = [rated('고래의 시간', 5), rated('겨울 정원', 3.5), rated('심야 버스', 4), rated('등대지기', 4)];
    const r = review(list, entries, new Map([[list[2]!, [film(5, '심야 버스')]]]));
    expect(r.changes.map((c) => [c.entry.id, c.stars, c.on])).toEqual([['a', 5, true], ['g', 4, true], ['e', 4, true], ['b', 5, true], ['c', 5, false]]);
    expect(r.same).toBe(1);
    expect(r.seen).toEqual([]);
  });

  it('달력에 없는 영화는 본 영화로 모으고, 못 찾은 제목을 알려 준다', () => {
    const list = [rated('유리 도시', 4), rated('모르는 영화', 2), rated('유리도시 감독판', 3)];
    const r = review(list, entries, new Map([[list[0]!, [film(9, '유리 도시')]], [list[2]!, [film(9, '유리 도시')]]]));
    expect(r.seen.map((s) => [s.film.movie.tmdbId, s.stars])).toEqual([[9, 4]]);
    expect(r.missing).toEqual(['모르는 영화']);
  });

  it('제목이 같은 두 편의 별점이 같으면 둘 다 그 별점을 받는다', () => {
    const list = [rated('밤손님', 4, 4), rated('겨울 정원', 5, 5)];
    const r = review(list, entries, new Map([[list[0]!, [film(21, '밤손님'), film(22, '밤손님')]]]));
    expect(r.twins).toEqual([]);
    expect(r.seen.map((s) => [s.film.movie.tmdbId, s.stars])).toEqual([[21, 4], [22, 4]]);
    expect(r.changes.map((c) => [c.entry.id, c.stars])).toEqual([['d', 5]]);
  });

  it('제목이 같은데 별점이 다르면 기록을 건드리지 않고, 달력에 없으면 별점 없이 기억한다', () => {
    const list = [rated('쌍둥이', 4, 2), rated('밤손님', 1.5, 3)];
    const r = review(list, entries, new Map([[list[1]!, [film(21, '밤손님'), film(22, '밤손님')]]]));
    expect(r.changes).toEqual([]);
    expect(r.twins).toEqual(['쌍둥이', '밤손님']);
    expect(r.seen.map((s) => [s.film.movie.tmdbId, s.stars])).toEqual([[21, 0], [22, 0]]);
  });
});
