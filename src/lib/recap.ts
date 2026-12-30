import { regulars, type Met } from './cast';
import { directorNames, type ByFilm } from './directors';
import { monthNo, weekdayOf, WEEKDAYS, yearOf } from './dates';
import { seatsOf, venue, type Venue } from './places';
import { counts, filmKey, inYear, peaks, rank, summarize, type Ranked, type Summary } from './stats';
import type { Entry, Movie } from './types';

/** One turn of the reel is a whole day of watching. */
const DAY = 24 * 60;

export interface Arc {
  entry: Entry;
  /** 0 is the first day. */
  day: number;
  /** Parts of a turn, 0 to 1. */
  from: number;
  to: number;
}

/** Films laid end to end on rings of 24 hours. One that runs past the end of a ring goes on in the next. */
export function reel(list: Entry[]): Arc[] {
  const arcs: Arc[] = [];
  let at = 0;
  for (const entry of list) {
    const end = at + (entry.movie.runtime ?? 0);
    while (at < end) {
      const day = Math.floor(at / DAY);
      const to = Math.min(end, (day + 1) * DAY);
      arcs.push({ entry, day, from: at / DAY - day, to: to / DAY - day });
      at = to;
    }
  }
  return arcs;
}

export interface SeatMap {
  /** Films with a seat that could be read. */
  films: number;
  rows: number;
  cols: number;
  /** How many films were seen from each seat, by "row-number". */
  taken: Map<string, number>;
  /** The rows sat in most (1 is the front), and how they are said: "H열". */
  topRows: number[];
  top: string[];
  /** Films seen from one of those rows. */
  inTop: number;
}

export function seatMap(list: Entry[]): SeatMap | null {
  const films = list.map((e) => seatsOf(e.seat)).filter((s) => s.length);
  if (!films.length) return null;
  const taken = new Map<string, number>();
  const rows: number[] = [];
  const names = new Map<number, string>();
  for (const seats of films) {
    for (const s of seats) taken.set(`${s.row}-${s.no}`, (taken.get(`${s.row}-${s.no}`) ?? 0) + 1);
    // Two seats side by side are still one film in that row.
    for (const row of new Set(seats.map((s) => s.row))) rows[row] = (rows[row] ?? 0) + 1;
    // Rows line up by their number; a letter is the usual name ("D열" before "라열").
    for (const s of seats) if (!names.has(s.row) || /^[A-Z]/.test(s.name)) names.set(s.row, s.name);
  }
  const perRow = Array.from(rows, (n) => n ?? 0);
  const top = peaks(perRow);
  const all = films.flat();
  return {
    films: films.length,
    rows: Math.max(...all.map((s) => s.row)),
    cols: Math.max(...all.map((s) => s.no)),
    taken,
    topRows: top,
    top: top.map((r) => names.get(r)!),
    inTop: perRow[top[0]!]!,
  };
}

/** Films watched more than once, most often first. */
export function rewatched(list: Entry[]): { movie: Movie; times: number }[] {
  const m = new Map<string | number, { movie: Movie; times: number }>();
  for (const { movie } of list) m.set(filmKey(movie), { movie, times: (m.get(filmKey(movie))?.times ?? 0) + 1 });
  return [...m.values()].filter((f) => f.times > 1).sort((a, b) => b.times - a.times);
}

/**
 * The year before, up to the same day. Null unless that year was recorded from its start:
 * a year that begins with the first use of the app would make every comparison wrong.
 */
export function yearBefore(all: Entry[], year: number, today: string): number | null {
  const before = inYear(all, year - 1);
  const older = all.some((e) => yearOf(e.date) < year - 1);
  if (!before.length || !(older || monthNo(before[0]!.date) <= 2)) return null;
  const until = yearOf(today) === year ? today.slice(5) : '12-31';
  return before.filter((e) => e.date.slice(5) <= until).length;
}

/** Records with a short review, favouring the films liked most and least, in the order they were seen. */
export function words(list: Entry[], n: number): Entry[] {
  const { average } = summarize(list);
  const strength = (e: Entry) => (e.rating ? Math.abs(e.rating - average) : 0) - Math.max(0, e.review.trim().length - 60) / 20;
  return list
    .filter((e) => e.review.trim())
    .sort((a, b) => strength(b) - strength(a))
    .slice(0, n)
    .sort((a, b) => list.indexOf(a) - list.indexOf(b));
}

/** "일요일의 드라마 관객": what the year was like, in a name. */
export function audience(list: Entry[]): string {
  const { genres } = summarize(list);
  const { weekdays } = counts(list);
  const days = peaks(weekdays);
  const weekend = (weekdays[0]! + weekdays[6]!) / Math.max(1, list.length);
  const when = days.length === 1 ? `${WEEKDAYS[days[0]!]}요일의 ` : weekend >= 0.6 ? '주말의 ' : '';
  const what = genres.filter((g) => g.count === genres[0]!.count).slice(0, 2).map((g) => g.name).join('·');
  return when || what ? `${when}${what ? `${what} ` : ''}관객` : `${list.length}편을 본 관객`;
}

export interface Recap {
  year: number;
  /** "올해", or "2025년" once that year is over. */
  when: string;
  list: Entry[];
  sum: Summary;
  /** Months gone by, for "so many a month". */
  span: number;
  months: Entry[][];
  topMonths: number[];
  weekdays: number[];
  topDays: number[];
  weekend: number;
  /** The most films on one day, and the days that had them. */
  busiest: { count: number; days: string[] };
  longest: Entry | null;
  before: number | null;
  again: { movie: Movie; times: number }[];
  venues: Record<Venue, number>;
  seats: SeatMap | null;
  director: Ranked | null;
  /** The actors met in more than one film. */
  cast: Met[];
  reviews: number;
  /** Films per rating, 0.5 first and 5 last. */
  ratings: number[];
  /** The films that share the highest rating, each once. */
  top: Entry[];
  /** The film of the year: the one chosen, or the only one with the highest rating. */
  best: Entry | null;
  audience: string;
}

export function recap(all: Entry[], year: number, today: string, directors?: ByFilm): Recap {
  const list = inYear(all, year);
  const sum = summarize(list);
  const { months, weekdays } = counts(list);
  const now = yearOf(today) === year;
  const highest = sum.best.filter((e) => e.rating === sum.best[0]!.rating);
  const chosen = highest.find((e) => e.pick);
  const top = highest.filter((e) => (chosen && filmKey(e.movie) === filmKey(chosen.movie) ? e === chosen : e === highest.find((o) => filmKey(o.movie) === filmKey(e.movie))));
  const perDay = new Map<string, number>();
  for (const e of list) perDay.set(e.date, (perDay.get(e.date) ?? 0) + 1);
  const most = Math.max(0, ...perDay.values());
  const timed = list.filter((e) => e.movie.runtime);
  // A film seen twice is still one film by its director.
  const films = new Map(list.map((e) => [filmKey(e.movie), e.movie]));
  const director = rank([...films.values()].flatMap((m) => directorNames(m, directors)))[0];
  const seen = (v: Venue) => list.filter((e) => venue(e) === v).length;
  return {
    year,
    when: now ? '올해' : `${year}년`,
    list,
    sum,
    span: now ? monthNo(today) : 12,
    months: months.map((_, m) => list.filter((e) => monthNo(e.date) === m + 1)),
    topMonths: peaks(months),
    weekdays,
    topDays: peaks(weekdays),
    weekend: list.filter((e) => [0, 6].includes(weekdayOf(e.date))).length,
    busiest: { count: most, days: [...perDay].filter(([, n]) => n === most).map(([d]) => d) },
    longest: timed.reduce<Entry | null>((a, e) => (!a || e.movie.runtime! > a.movie.runtime! ? e : a), null),
    before: yearBefore(all, year, today),
    again: rewatched(list),
    venues: { cinema: seen('cinema'), ott: seen('ott'), home: seen('home') },
    seats: seatMap(list),
    director: director && director.count > 1 ? director : null,
    cast: regulars(list),
    reviews: list.filter((e) => e.review.trim()).length,
    ratings: Array.from({ length: 10 }, (_, i) => list.filter((e) => e.rating === (i + 1) / 2).length),
    top,
    best: chosen ?? (top.length === 1 ? top[0]! : null),
    audience: audience(list),
  };
}
