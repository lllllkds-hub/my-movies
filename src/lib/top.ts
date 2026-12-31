import { yearOf } from './dates';
import { venue } from './places';
import { starsGiven, type Given } from './suggest';
import type { Entry, Marks } from './types';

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

export interface TopTen {
  /** Those with most stars, in the order of their titles where the stars are equal. */
  films: Given[];
  /** Those I left out, in the same order. */
  out: Given[];
  /** Films whose year is a guess, because it was not looked up yet when they opened. */
  unsure: number[];
}

/** My ten best among the films that opened in one year. */
export function topTen(entries: Entry[], marks: Marks, opened: ReadonlyMap<number, number | null>, year: number, leftOut: readonly number[] = []): TopTen {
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
  return { films: all.filter((f) => !isOut(f)).slice(0, 10), out: all.filter(isOut), unsure };
}
