import { apart, filmName } from '../receipt/film';
import type { Film } from './suggest';
import { respell } from './tmdb';
import type { Entry, Marks } from './types';

/** A film of the copied list, or films of the same name: then it has the stars of each. */
export interface Rated {
  title: string;
  stars: number[];
}

const STARS = /[★☆⭐]\uFE0F?\s*([0-5](?:[.,]\d)?)(?![\d.])/g;
/** Where the star is a picture only the number gets copied, in a line of its own or behind the title. */
const NUMBER = /^(?:(.*\S) )?([0-4][.,][05]|5[.,]0)$/;
/** "평균 ★ 3.9" is what everyone gives, "예상 ★ 4.1" a guess. */
const NOT_MINE = /(?:평균|예상)\s*(?:별점)?$/;
/** What stands between a title and its stars when all is in one line. */
const FILLER = /(?:\s*(?:평가함|(?:평균|예상)\s*(?:별점)?|[・·|:,-]))+$/;
/** "2019 ・ 미국", but not a film called "1999". */
const ABOUT = /^(?:19|20)\d\d\s*[・·•|,/]/;
/** Words of the page, and the "+3" on a poster for the other places to watch it. */
const BUTTON = /^(?:평가함|평가|영화|보고\s?싶어요|보는\s?중|더\s?보기|\+\d+)$/;

/** Every number of stars in a line, with the words in front of it. */
function starsIn(line: string): { stars: string; before: string }[] {
  let from = 0;
  const all = [...line.matchAll(STARS)].map((m) => {
    const before = line.slice(from, m.index).trim();
    from = m.index + m[0].length;
    return { stars: m[1]!, before };
  });
  const plain = all.length ? null : NUMBER.exec(line);
  return plain ? [{ stars: plain[2]!, before: plain[1] ?? '' }] : all;
}

/** Reads the list of rated films as copied from 왓챠피디아: a title, and in the line below it "평가함 ★ 4.5" or just "4.5". */
export function readRated(text: string): Rated[] {
  const films = new Map<string, Rated>();
  const lines = text
    .normalize('NFC')
    .split(/[\r\n]+/)
    .map((l) => l.replace(/[\u200B-\u200F\uFEFF]/g, '').replace(/\s+/g, ' ').trim())
    .filter((l) => l && !BUTTON.test(l));
  let title = '';
  for (const [i, line] of lines.entries()) {
    const all = starsIn(line);
    const next = starsIn(lines[i + 1] ?? '')[0];
    // "달나라 2.0" with "3.5" in the line below is a title that ends in a number.
    const titled = all[0]?.before && !/[★☆⭐]/.test(line) && next && !next.before.replace(FILLER, '');
    if (!all.length || titled) {
      if (!ABOUT.test(line)) title = line;
      continue;
    }
    const name = all.map((x) => x.before.replace(FILLER, '')).find(Boolean) || title;
    const mine = all.find((x) => !NOT_MINE.test(x.before));
    if (!mine) {
      title = name;
      continue;
    }
    const stars = Math.round(+mine.stars.replace(',', '.') * 2) / 2;
    title = '';
    if (!name || !stars) continue;
    const film = films.get(filmName(name)) ?? { title: name, stars: [] };
    film.stars.push(stars);
    films.set(filmName(name), film);
  }
  const list = [...films.values()];
  // Nearly every film twice is one list pasted twice, a few are films of the same name.
  if (list.filter((r) => r.stars.length > 1).length * 2 > list.length) for (const r of list) r.stars = [...new Set(r.stars)];
  return list;
}

/** One page of what a title finds. */
export type Search = (query: string, page: number) => Promise<{ films: Film[]; more: boolean }>;

/** The best-known film of that name, or as many of them as the list has. */
export async function findRated({ title, stars }: Rated, search: Search): Promise<Film[]> {
  const found = new Map<number, { film: Film; off: number }>();
  const same = () => [...found.values()].filter((x) => x.off === 0);
  for (const query of [title, ...respell(title)]) {
    for (let page = 1; page <= 3; page++) {
      const { films, more } = await search(query, page);
      for (const film of films) {
        const { tmdbId, title: name, original = name } = film.movie;
        found.set(tmdbId!, { film, off: Math.min(apart(title, name), apart(title, original)) });
      }
      // A name of one or two letters is part of so many others that the film itself may come late.
      if (same().length >= stars.length || !more || filmName(title).length > 3) break;
    }
    if (same().length) break;
  }
  // From 50 on only the beginning is the same, which here means another film.
  const all = [...found.values()].filter((x) => x.off < 50).sort((a, b) => a.off - b.off || b.film.votes - a.film.votes);
  return all.filter((x) => x.off === all[0]!.off).slice(0, stars.length).map((x) => x.film);
}

export interface Review {
  /** Records that would get other stars. `on` is off for an earlier viewing that had stars of its own. */
  changes: { entry: Entry; stars: number; on: boolean }[];
  /** Records that already have the stars of the list. */
  same: number;
  /** Films that are not in the calendar. Without stars when it is not clear which of two namesakes got which. */
  seen: { film: Film; stars: number }[];
  /** Films of the same name with different stars: nothing changes in their records. */
  twins: string[];
  /** Not found. */
  missing: string[];
}

/** Sorts out what is already known here. `entries` are the films watched so far, `ask` those that have to be looked up. */
export function known(list: Rated[], entries: Entry[], marks: Marks): { found: Map<Rated, Film[]>; ask: Rated[] } {
  const recorded = new Set(entries.map((e) => filmName(e.movie.title)));
  const marked = new Map(Object.values(marks).map((m) => [filmName(m.movie.title), { movie: m.movie, vote: m.vote, votes: m.votes }]));
  const found = new Map<Rated, Film[]>();
  const ask: Rated[] = [];
  for (const r of list) {
    const name = filmName(r.title);
    if (recorded.has(name)) continue;
    if (marked.has(name) && r.stars.length === 1) found.set(r, [marked.get(name)!]);
    else ask.push(r);
  }
  return { found, ask };
}

/** What would change, before anything does. `found` holds the films looked up; a title without one counts as not found. */
export function review(list: Rated[], entries: Entry[], found: Map<Rated, Film[]>): Review {
  const out: Review = { changes: [], same: 0, seen: [], twins: [], missing: [] };
  const done = [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const group = (key: (e: Entry) => string | number | null) => {
    const m = new Map<string | number, Entry[]>();
    for (const e of done) {
      const k = key(e);
      if (k !== null) m.set(k, [...(m.get(k) ?? []), e]);
    }
    return m;
  };
  const byName = group((e) => filmName(e.movie.title));
  const byId = group((e) => e.movie.tmdbId);
  const ids = new Set<number>();
  for (const r of list) {
    const films = found.get(r) ?? [];
    const records = byName.get(filmName(r.title)) ?? films.flatMap((f) => byId.get(f.movie.tmdbId!) ?? []);
    const clear = new Set(r.stars).size === 1;
    if (!clear) out.twins.push(r.title);
    if (records.length) {
      if (!clear) continue;
      for (const entry of records) {
        if (entry.rating === r.stars[0]) out.same++;
        else out.changes.push({ entry, stars: r.stars[0]!, on: entry.rating === records[0]!.rating });
      }
      continue;
    }
    if (!films.length) out.missing.push(r.title);
    for (const film of films) {
      if (ids.has(film.movie.tmdbId!)) continue;
      ids.add(film.movie.tmdbId!);
      out.seen.push({ film, stars: clear ? r.stars[0]! : 0 });
    }
  }
  out.changes.sort((a, b) => b.entry.date.localeCompare(a.entry.date));
  return out;
}
