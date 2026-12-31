import { yearOf } from './dates';
import { venue } from './places';
import { starsGiven, type Given } from './suggest';
import type { Entry, Marks, Settings } from './types';

/** One release of a film, as TMDB tells it. */
export interface Release {
  country: string;
  /** 1 is a premiere, 2 and 3 are cinemas, 4 to 6 downloads, discs and television. */
  kind: number;
  /** YYYY-MM-DD */
  day: string;
}

/** A film that reaches Korea more years than this after it was first shown anywhere is an old one, not a new one. */
const NEW = 3;

/** The year in which a film opened in Korea, or null when TMDB does not know. An old film shown here at last stays in its own year. */
export function openedIn(releases: Release[]): number | null {
  const first = (list: Release[]) => list.map((r) => r.day).sort()[0];
  const here = releases.filter((r) => r.country === 'KR' && r.kind > 1);
  const korea = first(here.filter((r) => r.kind < 4)) ?? first(here);
  if (!korea) return null;
  const made = yearOf(first(releases)!);
  return yearOf(korea) - made > NEW ? made : yearOf(korea);
}

/**
 * Without a date from TMDB: the year in which I first saw the film, unless that was at home, or else the one it was made in.
 * A film that does not belong here can be left out, but one that is missing cannot be put in.
 */
function guess(entries: Entry[], id: number, made: number) {
  const seen = entries.filter((e) => e.movie.tmdbId === id && !/^(ott|home)$/.test(venue(e) ?? '')).map((e) => yearOf(e.date));
  return seen.filter((y) => y >= made && y - made <= NEW).sort()[0] ?? made;
}

/** So many films make the ranking. */
export const PLACES = 10;
/** Films with this many stars can always get into it. */
const GOOD = 4;

export interface TopTen {
  /** Those that can get into the ranking: most stars first, in the order of their titles where the stars are equal. */
  films: Given[];
  /** The ones among them that I have put in order, the best first. Only the first ten count. */
  ranked: Given[];
  /** Those I left out. */
  out: Given[];
  /** Films whose year is a guess, because it was not looked up yet when they opened. */
  unsure: number[];
}

/** The best films that opened in one year, and my order of them. */
export function topTen(entries: Entry[], marks: Marks, opened: ReadonlyMap<number, number | null>, year: number, { leftOut = [], ranking = {} }: Settings = {}): TopTen {
  const unsure: number[] = [];
  const all: Given[] = [];
  for (const [id, film] of starsGiven(entries, marks)) {
    const made = film.movie.year ?? 0;
    if (!film.stars || made > year || year - made > NEW) continue;
    const known = opened.get(id);
    if (known === undefined) unsure.push(id);
    if ((known ?? guess(entries, id, made)) === year) all.push(film);
  }
  all.sort((a, b) => b.stars - a.stars || a.movie.title.localeCompare(b.movie.title, 'ko'));
  const isOut = (f: Given) => leftOut.includes(f.movie.tmdbId!);
  const kept = all.filter((f) => !isOut(f));
  // Too few good ones: everyone who could still be the tenth.
  const least = Math.min(GOOD, kept[PLACES - 1]?.stars ?? 0);
  const films = kept.filter((f) => f.stars >= least);
  const ranked = (ranking[year] ?? []).flatMap((id) => films.find((f) => f.movie.tmdbId === id) ?? []);
  return { films, ranked, out: all.filter(isOut), unsure };
}
