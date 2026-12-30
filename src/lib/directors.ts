import type { Given } from './suggest';
import type { Actor, Movie } from './types';

/** Directors by a film's TMDB number: missing while a film was not looked up, empty when nobody is known. */
export type ByFilm = ReadonlyMap<number, Actor[]>;

export interface Directed {
  director: Actor;
  /** The films I have seen, those with most stars first. */
  films: Given[];
  /** The mean of my stars for them, 0 without any. */
  average: number;
}

const byName = (a: Directed, b: Directed) => a.director.name.localeCompare(b.director.name, 'ko');
export const byFilms = (a: Directed, b: Directed) => b.films.length - a.films.length || b.average - a.average || byName(a, b);
export const byStars = (a: Directed, b: Directed) => b.average - a.average || b.films.length - a.films.length || byName(a, b);

/** Everyone who directed these films, the ones with most of them first. */
export function directed(given: ReadonlyMap<number, Given>, by: ByFilm): Directed[] {
  const people = new Map<number, { director: Actor; films: Given[] }>();
  for (const [id, film] of given) {
    for (const director of by.get(id) ?? []) {
      const d = people.get(director.id) ?? { director, films: [] };
      d.films.push(film);
      people.set(director.id, d);
    }
  }
  return [...people.values()]
    .map(({ director, films }) => {
      const rated = films.filter((f) => f.stars > 0);
      return {
        director,
        films: films.sort((a, b) => b.stars - a.stars || (b.movie.year ?? 0) - (a.movie.year ?? 0)),
        average: rated.length ? rated.reduce((s, f) => s + f.stars, 0) / rated.length : 0,
      };
    })
    .sort(byFilms);
}

/** The names of a film's directors, in Korean once they were looked up. */
export function directorNames(m: Movie, by?: ByFilm): string[] {
  const found = by?.get(m.tmdbId ?? 0);
  return found?.length ? found.map((d) => d.name) : (m.director?.split(', ') ?? []);
}
