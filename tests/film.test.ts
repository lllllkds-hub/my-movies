import { describe, expect, it } from 'vitest';
import type { Hit } from '../src/lib/tmdb';
import { chooseFilm } from '../src/receipt/film';

let id = 0;
const film = (title: string, released: string, original = title): Hit => ({ id: ++id, title, original, released, poster: null });
const DATE = '2026-12-30';

const now = [film('고래의 시간', '2026-12-16'), film('우주 고양이 2', '2026-12-24'), film('극장판 달빛의 검: 끝없는 성', '2026-12-10'), film('얼굴', '2026-11-20')];
const older = [film('우주 고양이', '2024-05-01'), film('겨울 정원', '2001-10-20'), film('얼굴', '1999-01-01'), film('등대', '1987-03-01'), film('등대', '2003-03-01')];
const showing = new Set(now.map((f) => f.id));
const choose = (...titles: string[]) => chooseFilm(titles, [...older, ...now], showing, DATE)?.title ?? null;

describe('티켓의 제목으로 영화 고르기', () => {
  it('띄어쓰기, 문장 부호, 한 획 차이는 같은 제목으로 본다', () => {
    expect(choose('고래의시간')).toBe('고래의 시간');
    expect(choose('고레의 시간')).toBe('고래의 시간');
    expect(choose('달빛의 검 - 끝없는 성')).toBe('극장판 달빛의 검: 끝없는 성');
  });
  it('화면에서 잘린 긴 제목도 찾는다', () => {
    expect(choose('극장판 달빛의 검: 끝없')).toBe('극장판 달빛의 검: 끝없는 성');
  });
  it('속편과 전편을 헷갈리지 않는다', () => {
    expect(choose('우주 고양이 2')).toBe('우주 고양이 2');
    expect(choose('우주 고양이 3')).toBeNull();
  });
  it('같은 제목이 여럿이면 그때 상영한 영화를 고른다', () => {
    expect(chooseFilm(['얼굴'], [...older, ...now], showing, DATE)?.released).toBe('2026-11-20');
  });
  it('다시 상영하는 옛 영화는 하나뿐일 때만 고른다', () => {
    expect(choose('겨울 정원 25주년 특별판')).toBe('겨울 정원');
    expect(choose('등대')).toBeNull();
  });
  it('제목이 아닌 글자가 먼저 나와도 다음 후보에서 찾고, 옛 영화와 우연히 같은 말에는 속지 않는다', () => {
    expect(choose('단 한 번의 기회', '고래의 시간')).toBe('고래의 시간');
    expect(choose('단 한 번의 기회', '겨울 정원')).toBeNull();
    expect(choose('15 고래의 시간', '고래의 시간')).toBe('고래의 시간');
  });
});
