import { monthOf, weekdayOf, yearOf } from './dates';
import type { Entry, Movie } from './types';

export interface Ranked { name: string; count: number }

export interface Summary {
  count: number;
  /** Sum of the known running times. */
  minutes: number;
  /** Films whose running time is unknown, so `minutes` leaves them out. */
  unknown: number;
  /** Mean of the rated films, 0 when none is rated. */
  average: number;
  rated: number;
  places: Ranked[];
  genres: Ranked[];
  /** Highest rated first; the earlier film wins a tie. */
  best: Entry[];
}

const byDate = (a: Entry, b: Entry) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt;

/** The same for every record of one film. */
export const filmKey = (m: Movie) => m.tmdbId ?? m.title;

/** Counts equal names, the most frequent first. */
export const rank = (names: string[]): Ranked[] => {
  const m = new Map<string, number>();
  for (const n of names) if (n) m.set(n, (m.get(n) ?? 0) + 1);
  return [...m].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'));
};

export function summarize(entries: Entry[]): Summary {
  const rated = entries.filter((e) => e.rating > 0);
  return {
    count: entries.length,
    minutes: entries.reduce((s, e) => s + (e.movie.runtime ?? 0), 0),
    unknown: entries.filter((e) => !e.movie.runtime).length,
    average: rated.length ? rated.reduce((s, e) => s + e.rating, 0) / rated.length : 0,
    rated: rated.length,
    places: rank(entries.map((e) => e.place.trim())),
    genres: rank(entries.flatMap((e) => e.movie.genres ?? [])),
    best: [...rated].sort((a, b) => b.rating - a.rating || byDate(a, b)),
  };
}

export const inYear = (entries: Entry[], year: number) => entries.filter((e) => yearOf(e.date) === year).sort(byDate);
export const inMonth = (entries: Entry[], ym: string) => entries.filter((e) => monthOf(e.date) === ym).sort(byDate);
export const onDay = (entries: Entry[], date: string) => entries.filter((e) => e.date === date).sort(byDate);

/** Films per month (index 0 = January) and per weekday (index 0 = Sunday). */
export function counts(entries: Entry[]) {
  const months = Array<number>(12).fill(0);
  const weekdays = Array<number>(7).fill(0);
  for (const e of entries) {
    months[+e.date.slice(5, 7) - 1]!++;
    weekdays[weekdayOf(e.date)]!++;
  }
  return { months, weekdays };
}

/** Every index that shares the highest count, so a tie is never reported as one winner. */
export function peaks(values: number[]): number[] {
  const max = Math.max(...values, 0);
  return max ? values.flatMap((v, i) => (v === max ? [i] : [])) : [];
}

export const years = (entries: Entry[], current: number) =>
  [...new Set([current, ...entries.map((e) => yearOf(e.date))])].sort((a, b) => b - a);

/** "97시간 12분" */
export const hours = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h && `${h.toLocaleString('ko')}시간`, (m || !h) && `${m}분`].filter(Boolean).join(' ');
};

/** "3편 · 6시간 12분 · 예매 1편": what a month holds. Films booked for a later day are counted apart. */
export function monthLine(films: Entry[], today: string): string {
  const { count, minutes } = summarize(films.filter((e) => e.date <= today));
  const booked = films.length - count;
  return [count > 0 && `${count}편`, minutes > 0 && hours(minutes), booked > 0 && `예매 ${booked}편`].filter(Boolean).join(' · ');
}

/** A mean rating with one decimal: 4.1, 4.0 */
export const score = (n: number) => n.toFixed(1);
