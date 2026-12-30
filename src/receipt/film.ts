import { addDays } from '../lib/dates';
import { inCinemas, searchMovies, type Hit } from '../lib/tmdb';
import { bareTitle, jamoDistance } from './parse';

/** What a cinema adds to a title and TMDB leaves out, or the other way round. */
const EXTRAS = /\d+\s?주년(?:\s?기념)?|특별판|특별\s?상영|재개봉|리마스터(?:링|드)?|감독판|확장판|디렉터스\s?컷|무삭제판?|극장판|앵콜|앙코르|4K/gi;
/** A title without spaces, signs and such extras. */
export const filmName = (s: string) => bareTitle(s.replace(EXTRAS, ' ')) || bareTitle(s) || s.trim();
const digits = (s: string) => s.replace(/\D/g, '');

/** 0 for the same title, more for every stroke misread, Infinity for another film. */
export function apart(read: string, title: string): number {
  const [a, b] = [filmName(read), filmName(title)];
  if (a === b) return 0;
  // "주토피아" and "주토피아 2" are one letter apart, and two films.
  if (!a || digits(a) !== digits(b)) return Infinity;
  const d = jamoDistance(a, b);
  if (d <= Math.max(b.length > 2 ? 1 : 0, b.normalize('NFD').length * 0.1)) return d;
  // Cut off at the edge of the screen: "극장판 귀멸의 칼날: 무한"
  return a.length > 3 && a.length * 2 >= b.length && b.startsWith(a) ? 50 : Infinity;
}

/**
 * The film that a ticket names, or null when it could be more than one. `titles` is what was read, most
 * likely first; `showing` holds the films in cinemas around that day.
 */
export function chooseFilm(titles: string[], films: Hit[], showing: ReadonlySet<number>, date: string): Hit | null {
  let older: Hit | null = null;
  for (const title of titles) {
    const all = films.map((film) => ({ film, d: Math.min(apart(title, film.title), apart(title, film.original)) }));
    const best = Math.min(...all.map((x) => x.d));
    if (best === Infinity) continue;
    const same = all.filter((x) => x.d === best).map((x) => x.film);
    const recent = (f: Hit) => f.released >= addDays(date, -550) && f.released <= addDays(date, 60);
    for (const now of [same.filter((f) => showing.has(f.id)), same.filter(recent)]) {
      if (now.length) return now.length === 1 ? now[0]! : null;
    }
    // An old film shown again. Only the likeliest title counts, as other words may be the name of some old film.
    if (best === 0 && same.length === 1 && titles[0]!.endsWith(title)) older ??= same[0]!;
  }
  return older;
}

/** Looks up what was read from a ticket. `query` is what to search for by hand when the film is not certain. */
export async function findFilm(titles: string[], date: string, tmdbKey: string): Promise<{ film: Hit | null; query: string }> {
  const signal = AbortSignal.timeout(8000);
  const [showing, ...found] = await Promise.all(
    [inCinemas(date, tmdbKey, signal), ...titles.map((t) => searchMovies(t, tmdbKey, signal))].map((p) => p.catch((): Hit[] => [])),
  );
  const films = [...new Map([...showing!, ...found.flat()].map((f) => [f.id, f])).values()];
  return {
    film: chooseFilm(titles, films, new Set(showing!.map((f) => f.id)), date),
    query: titles.find((_, i) => found[i]!.length) ?? titles[0] ?? '',
  };
}
