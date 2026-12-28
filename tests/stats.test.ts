import { describe, expect, it } from 'vitest';
import { addDays, addMonths, isDate, longDate, monthWeeks, today, weekdayOf } from '../src/lib/dates';
import { fitGrid } from '../src/lib/grid';
import { counts, hours, inYear, monthLine, peaks, score, summarize, years } from '../src/lib/stats';
import type { Entry } from '../src/lib/types';

let n = 0;
const film = (date: string, o: { rating?: number; runtime?: number; place?: string; genres?: string[] } = {}): Entry => ({
  id: `e${++n}`,
  date,
  movie: { tmdbId: null, title: `영화 ${n}`, ...(o.runtime && { runtime: o.runtime }), ...(o.genres && { genres: o.genres }) },
  rating: o.rating ?? 0,
  review: '',
  place: o.place ?? '',
  seat: '',
  ticket: false,
  cover: false,
  createdAt: n,
  updatedAt: n,
});

describe('날짜', () => {
  it('달력은 일요일부터 시작하고 그 달의 날짜만 담는다', () => {
    const dec = monthWeeks('2026-12');
    expect(dec).toHaveLength(5);
    expect(dec[0]).toEqual([null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(dec[4]!.filter(Boolean)).toHaveLength(5);
    expect(monthWeeks('2026-08')).toHaveLength(6);
    expect(monthWeeks('2026-02')).toHaveLength(4);
    expect(monthWeeks('2028-02').flat().filter(Boolean)).toHaveLength(29);
  });
  it('한국의 이른 아침에도 그날 날짜다', () => {
    expect(today(new Date(2026, 11, 28, 0, 5))).toBe('2026-12-28');
    expect(today(new Date(2026, 0, 1, 23, 59))).toBe('2026-01-01');
  });
  it('달을 더하고 뺄 때 해가 넘어간다', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-03', -15)).toBe('2024-12');
  });
  it('날을 더하고 뺄 때 달과 해, 윤년이 맞는다', () => {
    expect(addDays('2026-12-28', 11)).toBe('2027-01-08');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });
  it('요일과 날짜 표기', () => {
    expect(weekdayOf('2026-12-28')).toBe(1);
    expect(longDate('2026-12-24', '2026-12-28')).toBe('12월 24일 목요일');
    expect(longDate('2025-03-07', '2026-12-28')).toBe('2025년 3월 7일 금요일');
  });
  it('없는 날짜를 가려낸다', () => {
    expect(['2026-02-28', '2028-02-29'].every(isDate)).toBe(true);
    expect(['2026-02-29', '2026-13-01', '2026-00-10', '26-1-1', '2026-04-31', ''].some(isDate)).toBe(false);
  });
});

describe('통계', () => {
  const year = [
    film('2026-01-03', { rating: 4, runtime: 120, place: 'CGV 왕십리', genres: ['드라마', '가족'] }),
    film('2026-01-31', { rating: 5, runtime: 95, place: 'CGV 왕십리', genres: ['드라마'] }),
    film('2026-08-01', { runtime: 100, place: '넷플릭스' }),
    film('2026-08-02', { rating: 5 }),
    film('2025-12-31', { rating: 1, runtime: 999 }),
  ];
  it('한 해의 편수, 시간, 평균 별점을 센다', () => {
    const s = summarize(inYear(year, 2026));
    expect([s.count, s.minutes, s.unknown, s.rated]).toEqual([4, 315, 1, 3]);
    expect(score(s.average)).toBe('4.7');
    expect(s.places[0]).toEqual({ name: 'CGV 왕십리', count: 2 });
    expect(s.genres[0]).toEqual({ name: '드라마', count: 2 });
    expect(s.best.map((e) => e.date)).toEqual(['2026-01-31', '2026-08-02', '2026-01-03']);
  });
  it('별점을 하나도 안 매겼으면 평균이 0이다', () => {
    expect(summarize([film('2026-01-01')]).average).toBe(0);
    expect(summarize([]).count).toBe(0);
  });
  it('월별, 요일별로 센다', () => {
    const c = counts(inYear(year, 2026));
    expect(c.months).toEqual([2, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0]);
    expect(c.weekdays).toEqual([1, 0, 0, 0, 0, 0, 3]);
  });
  it('가장 많은 달이 여럿이면 모두 알려 준다', () => {
    expect(peaks([2, 0, 2, 1])).toEqual([0, 2]);
    expect(peaks([0, 0])).toEqual([]);
  });
  it('기록이 없어도 올해는 고를 수 있다', () => {
    expect(years(year, 2026)).toEqual([2026, 2025]);
    expect(years([], 2027)).toEqual([2027]);
  });
  it('아직 보지 않은 예매는 본 편수와 시간에 넣지 않는다', () => {
    const month = [film('2026-12-27', { runtime: 120 }), film('2026-12-28', { runtime: 100 }), film('2026-12-30', { runtime: 90 })];
    expect(monthLine(month, '2026-12-28')).toBe('2편 · 3시간 40분 · 예매 1편');
    expect(monthLine(month, '2026-12-30')).toBe('3편 · 5시간 10분');
    expect(monthLine(month.slice(2), '2026-12-28')).toBe('예매 1편');
    expect(monthLine([], '2026-12-28')).toBe('');
  });
  it('시간 표기', () => {
    expect([0, 59, 60, 125, 60000].map(hours)).toEqual(['0분', '59분', '1시간', '2시간 5분', '1,000시간']);
  });
});

describe('포스터 배치', () => {
  it('어떤 편수도 주어진 넓이를 벗어나지 않는다', () => {
    for (const [w, h] of [[368, 400], [360, 500], [1000, 700]] as const) {
      for (let k = 1; k <= 120; k++) {
        const g = fitGrid(k, w, h, 8);
        expect(g.cols * g.rows).toBeGreaterThanOrEqual(k);
        expect(g.cols * g.cell + (g.cols - 1) * 8).toBeLessThanOrEqual(w + 0.01);
        expect(g.rows * g.cell * 1.5 + (g.rows - 1) * 8).toBeLessThanOrEqual(h + 0.01);
      }
    }
  });
});
