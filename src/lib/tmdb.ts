import { addDays, today } from './dates';
import type { Film } from './suggest';
import { openedIn } from './top';
import type { Actor, Movie } from './types';

const API = 'https://api.themoviedb.org/3';

export type TmdbProblem = 'key' | 'offline' | 'busy' | 'other';
export class TmdbError extends Error {
  constructor(readonly problem: TmdbProblem) {
    super(problem);
  }
}

export const tmdbMessage: Record<TmdbProblem, string> = {
  key: 'TMDB 키가 맞지 않아요. 설정에서 다시 확인해 주세요.',
  offline: '인터넷에 연결되어 있지 않아 영화 정보를 찾을 수 없어요.',
  busy: '요청이 몰려 잠시 쉬고 있어요. 조금 뒤에 다시 시도해 주세요.',
  other: 'TMDB에서 답을 받지 못했어요. 조금 뒤에 다시 시도해 주세요.',
};

export interface Hit {
  id: number;
  title: string;
  original: string;
  released: string;
  poster: string | null;
}

interface RawMovie {
  id: number;
  title: string;
  original_title: string;
  release_date?: string;
  poster_path: string | null;
  adult?: boolean;
  genre_ids?: number[];
  vote_average?: number;
  vote_count?: number;
}
interface RawDetails extends RawMovie {
  runtime: number | null;
  genres: { name: string }[];
  overview?: string;
  credits?: { cast?: RawActor[]; crew: RawCrew[] };
}
interface RawPage {
  results: RawMovie[];
  total_pages?: number;
}

interface RawPerson {
  id: number;
  name: string;
}
interface RawActor extends RawPerson {
  profile_path: string | null;
}
interface RawCrew extends RawActor {
  job: string;
}

interface RawPoster {
  file_path: string;
  iso_639_1: string | null;
}

async function get<T>(path: string, params: Record<string, string>, key: string, signal?: AbortSignal): Promise<T> {
  const url = new URL(API + path);
  for (const [k, v] of Object.entries({ language: 'ko-KR', ...params })) if (v) url.searchParams.set(k, v);
  // The short "API Key" goes in the address, the long "Read Access Token" in a header.
  const token = key.length > 60;
  if (!token) url.searchParams.set('api_key', key);
  let res: Response;
  try {
    res = await fetch(url, { signal, headers: token ? { Authorization: `Bearer ${key}` } : {} });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new TmdbError('offline');
  }
  if (res.status === 401) throw new TmdbError('key');
  if (res.status === 429) throw new TmdbError('busy');
  if (!res.ok) throw new TmdbError('other');
  return (await res.json()) as T;
}

/** Asks again a little later when TMDB says that it was asked too much. */
export async function patiently<T>(ask: () => Promise<T>): Promise<T> {
  for (let wait = 1500; ; wait *= 2) {
    try {
      return await ask();
    } catch (e) {
      if (!(e instanceof TmdbError && e.problem === 'busy') || wait > 12_000) throw e;
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

/** Does the same for many things, a few at a time. The first failure ends it. */
export async function eachOf<T>(items: T[], atOnce: number, run: (item: T) => Promise<void>) {
  let i = 0;
  const worker = async () => {
    try {
      while (i < items.length) await run(items[i++]!);
    } catch (e) {
      i = items.length;
      throw e;
    }
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
}

const toHit = (m: RawMovie): Hit => ({
  id: m.id,
  title: m.title,
  original: m.original_title,
  released: m.release_date ?? '',
  poster: m.poster_path,
});

/** Other spellings worth a try when a title finds nothing ("범죄도시4" / "범죄도시 4"). */
export function respell(q: string): string[] {
  const t = q.trim();
  const out = [t.replace(/([가-힣A-Za-z])(\d+)$/, '$1 $2'), t.replace(/\s+/g, ''), t.split(/\s*[:：\-–(\[]/)[0]!.trim()];
  return [...new Set(out)].filter((s) => s && s !== t);
}

/** The invented films of the preview; the real build drops them. */
const sample = async () => (import.meta.env.MODE === 'preview' ? (await import('../preview/sample')).catalog : null);

export async function searchMovies(q: string, key: string, signal?: AbortSignal): Promise<Hit[]> {
  const films = await sample();
  if (films) return films.search(q);
  for (const query of [q.trim(), ...respell(q)]) {
    const r = await get<{ results: RawMovie[] }>('/search/movie', { query, include_adult: 'false', region: 'KR' }, key, signal);
    if (r.results.length) return r.results.map(toHit);
  }
  return [];
}

export async function nowPlaying(key: string, signal?: AbortSignal): Promise<Hit[]> {
  const films = await sample();
  if (films) return films.playing();
  return (await get<{ results: RawMovie[] }>('/movie/now_playing', { region: 'KR' }, key, signal)).results.map(toHit);
}

/** Films that opened in Korean cinemas in the weeks around a day, the ones shown again included. */
export async function inCinemas(date: string, key: string, signal?: AbortSignal): Promise<Hit[]> {
  const films = await sample();
  if (films) return films.playing();
  const days = { 'release_date.gte': addDays(date, -60), 'release_date.lte': addDays(date, 14) };
  const page = (n: number) =>
    get<{ results: RawMovie[] }>('/discover/movie', { region: 'KR', with_release_type: '2|3', ...days, page: `${n}` }, key, signal);
  return (await Promise.all([1, 2, 3].map(page))).flatMap((r) => r.results.map(toHit));
}

/** What the search knows about a film; the details come later. */
export const asMovie = (h: Hit): Movie => ({
  tmdbId: h.id,
  title: h.title,
  ...(h.original !== h.title && { original: h.original }),
  ...(h.released && { year: +h.released.slice(0, 4) }),
  ...(h.poster && { poster: h.poster }),
});

export async function movieDetails(id: number, key: string, signal?: AbortSignal): Promise<Movie> {
  const films = await sample();
  if (films) return films.details(id);
  return fromDetails(await get<RawDetails>(`/movie/${id}`, { append_to_response: 'credits' }, key, signal));
}

const directors = (m: RawDetails) => m.credits?.crew.filter((c) => c.job === 'Director') ?? [];

const fromDetails = (m: RawDetails): Movie => ({
  tmdbId: m.id,
  title: m.title,
  ...(m.original_title !== m.title && { original: m.original_title }),
  ...(m.release_date && { year: +m.release_date.slice(0, 4) }),
  ...(m.runtime && { runtime: m.runtime }),
  ...(m.genres.length && { genres: m.genres.map((g) => g.name) }),
  ...(m.poster_path && { poster: m.poster_path }),
  ...(directors(m).length && { director: directors(m).map((c) => c.name).join(', ') }),
});

/** Every poster of a film, re-releases included: the Korean ones first, then those without words, then the rest. */
export async function moviePosters(id: number, key: string, signal?: AbortSignal): Promise<string[]> {
  const films = await sample();
  if (films) return films.posters(id);
  // Asked for in one language, TMDB leaves out the posters in all the others.
  const { posters } = await get<{ posters: RawPoster[] }>(`/movie/${id}/images`, { language: '' }, key, signal);
  const rank = (p: RawPoster) => (p.iso_639_1 === 'ko' ? 0 : p.iso_639_1 ? 2 : 1);
  return posters.sort((a, b) => rank(a) - rank(b)).map((p) => p.file_path);
}

/** What stands on the video tape of a film. A part is missing when TMDB does not have it. */
export interface TapeFacts {
  /** The English title. */
  title?: string;
  /** A poster without words. */
  art?: string;
}

export async function tapeFacts(id: number, key: string, signal?: AbortSignal): Promise<TapeFacts> {
  if (await sample()) return {};
  const m = await get<RawMovie & { images?: { posters: RawPoster[] } }>(
    `/movie/${id}`, { language: 'en-US', append_to_response: 'images', include_image_language: 'null' }, key, signal,
  );
  const art = m.images?.posters.find((p) => !p.iso_639_1)?.file_path;
  return { ...(m.title && { title: m.title }), ...(art && { art }) };
}

/**
 * The Korean name among a person's other names. TMDB gives it by itself only for those who have a Korean page.
 * "Steven Yeun" is also "연상엽", but known as "스티븐 연": the one with as many words comes first.
 */
export function koreanName(name: string, others: string[]): string {
  const words = (s: string) => s.trim().split(/\s+/).length;
  const korean = others.map((s) => s.trim()).filter((s) => /^[가-힣][가-힣\s·.-]*$/.test(s));
  return korean.find((s) => words(s) === words(name)) ?? korean[0] ?? name;
}

/** Who acts in these films. `names` keeps the names found so far, by person, and gains the new ones. */
export async function movieCast(films: number[], key: string, names: Map<number, string>, atOnce: number): Promise<Map<number, Actor[]>> {
  const casts = await Promise.all(films.map((id) => get<{ cast: RawActor[] }>(`/movie/${id}/credits`, {}, key).catch(orNothing)));
  const main = casts.map((c) => c && leads(c.cast, 10));
  await learnNames(main.flatMap((c) => c ?? []), key, names, atOnce);
  return new Map(films.flatMap((id, i) => (main[i] ? [[id, main[i].map((a) => toActor(a, names))] as const] : [])));
}

/** Who directed these films. Those of which TMDB knows nobody are left out. `names` as above. */
export async function movieDirectors(films: number[], key: string, names: Map<number, string>, atOnce: number): Promise<Map<number, Actor[]>> {
  const found = new Map<number, RawActor[]>();
  await eachOf(films, atOnce, async (id) => {
    const c = await patiently(() => get<{ crew: RawCrew[] }>(`/movie/${id}/credits`, {}, key)).catch(orNothing);
    const people = leads(c?.crew?.filter((p) => p.job === 'Director') ?? [], Infinity);
    if (people.length) found.set(id, people);
  });
  await learnNames([...found.values()].flat(), key, names, atOnce);
  return new Map([...found].map(([id, people]) => [id, people.map((p) => toActor(p, names))]));
}

interface RawReleases {
  results: { iso_3166_1: string; release_dates: { type: number; release_date: string }[] }[];
}

/** The year in which these films opened in Korea. Null for those of which TMDB does not know it. */
export async function movieOpenings(films: number[], key: string, atOnce: number): Promise<Map<number, number | null>> {
  const found = new Map<number, number | null>();
  await eachOf(films, atOnce, async (id) => {
    const r = await patiently(() => get<RawReleases>(`/movie/${id}/release_dates`, {}, key)).catch(orNothing);
    const releases = (r?.results ?? []).flatMap((c) =>
      c.release_dates.map((d) => ({ country: c.iso_3166_1, kind: d.type, day: d.release_date.slice(0, 10) })),
    );
    found.set(id, openedIn(releases));
  });
  return found;
}

/** A film or person that TMDB took out must not hold up the others. */
export const orNothing = (e: unknown) => {
  if (e instanceof TmdbError && e.problem === 'other') return null;
  throw e;
};

/** The first names of a list. Someone with two parts is listed twice. */
const leads = (cast: RawActor[], most: number) => [...new Map(cast.map((a) => [a.id, a])).values()].slice(0, most);

const toActor = (a: RawActor, names: Map<number, string>): Actor => ({ id: a.id, name: names.get(a.id)!, ...(a.profile_path && { photo: a.profile_path }) });

/** Finds the Korean names of these people and adds them to `names`. */
async function learnNames(people: RawPerson[], key: string, names: Map<number, string>, atOnce: number) {
  for (const a of people) if (/[가-힣]/.test(a.name)) names.set(a.id, a.name);
  const foreign = [...new Map(people.filter((a) => !names.has(a.id)).map((a) => [a.id, a])).values()];
  await eachOf(foreign, atOnce, async (a) => {
    const p = await patiently(() => get<{ also_known_as?: string[] }>(`/person/${a.id}`, {}, key)).catch(orNothing);
    names.set(a.id, koreanName(a.name, p?.also_known_as ?? []));
  });
}

/* ---------- For the suggestions ---------- */

/** Genre names by number: lists of films give only the numbers. */
export type Genres = Record<number, string>;

export async function genreNames(key: string): Promise<Genres> {
  if (await sample()) return { 1: '드라마' };
  const { genres } = await get<{ genres: { id: number; name: string }[] }>('/genre/movie/list', {}, key);
  return Object.fromEntries(genres.map((g) => [g.id, g.name]));
}

const toFilm = (m: RawMovie, genres: Genres): Film => {
  const names = (m.genre_ids ?? []).flatMap((id) => genres[id] ?? []);
  return { movie: { ...asMovie(toHit(m)), ...(names.length && { genres: names }) }, vote: m.vote_average ?? 0, votes: m.vote_count ?? 0 };
};

/** Films that are out and that more than a handful of people have seen. */
const worthAMention = (list: RawMovie[], genres: Genres) =>
  list.filter((m) => !m.adult && m.release_date && m.release_date <= today() && (m.vote_count ?? 0) >= 10).map((m) => toFilm(m, genres));

/** A film with the votes of TMDB's users, the films that TMDB recommends beside it, and the numbers of its directors. */
export async function filmAndNext(id: number, key: string, genres: Genres): Promise<{ film: Film; next: Film[]; by: number[] }> {
  const films = await sample();
  if (films) return films.next(id);
  const m = await get<RawDetails & { recommendations?: RawPage }>(`/movie/${id}`, { append_to_response: 'recommendations,credits' }, key);
  return {
    film: { movie: fromDetails(m), vote: m.vote_average ?? 0, votes: m.vote_count ?? 0 },
    next: worthAMention(m.recommendations?.results ?? [], genres),
    by: directors(m).map((c) => c.id),
  };
}

/** The Korean name of a director and what they made, the best known first. */
export async function filmsBy(director: number, key: string, genres: Genres): Promise<{ name: string; films: Film[] }> {
  const films = await sample();
  if (films) return films.by(director);
  const p = await get<RawPerson & { also_known_as?: string[]; movie_credits?: { crew: (RawMovie & { job: string })[] } }>(
    `/person/${director}`, { append_to_response: 'movie_credits' }, key,
  );
  const made = (p.movie_credits?.crew ?? []).filter((m) => m.job === 'Director').sort((a, b) => (b.vote_count ?? 0) - (a.vote_count ?? 0));
  return { name: /[가-힣]/.test(p.name) ? p.name : koreanName(p.name, p.also_known_as ?? []), films: worthAMention(made, genres) };
}

/** What an actor is best known for. */
export async function filmsWith(actor: number, key: string, genres: Genres): Promise<Film[]> {
  const films = await sample();
  if (films) return [];
  return worthAMention((await get<RawPage>('/discover/movie', { with_cast: `${actor}`, sort_by: 'vote_count.desc', include_adult: 'false' }, key)).results, genres);
}

/** The films that TMDB's users rate highest: of all, or of the Korean ones. */
export async function praised(korean: boolean, page: number, key: string, genres: Genres): Promise<Film[]> {
  const films = await sample();
  if (films) return page > 1 || korean ? [] : films.praised();
  const r = korean
    ? get<RawPage>('/discover/movie', { with_original_language: 'ko', sort_by: 'vote_average.desc', 'vote_count.gte': '100', include_adult: 'false', page: `${page}` }, key)
    : get<RawPage>('/movie/top_rated', { page: `${page}` }, key);
  return worthAMention((await r).results, genres);
}

/** One page of what a title finds, with the votes that tell the well-known film from its namesakes. */
export async function searchFilms(query: string, page: number, key: string, genres: Genres, signal?: AbortSignal): Promise<{ films: Film[]; more: boolean }> {
  const films = await sample();
  if (films) return { films: await films.rated(query), more: false };
  const r = await get<RawPage>('/search/movie', { query, include_adult: 'false', region: 'KR', page: `${page}` }, key, signal);
  return { films: r.results.map((m) => toFilm(m, genres)), more: (r.total_pages ?? 1) > page };
}

/** What helps to decide on a film. */
export interface FilmPage {
  movie: Movie;
  plot: string;
  cast: Actor[];
  /** The directors with their Korean names. A record keeps the names that TMDB gives, as all the others do. */
  director: string;
}

export async function filmPage(id: number, key: string, names: Map<number, string>, atOnce: number): Promise<FilmPage> {
  const films = await sample();
  if (films) return films.page(id);
  const m = await get<RawDetails>(`/movie/${id}`, { append_to_response: 'credits' }, key);
  const cast = leads(m.credits?.cast ?? [], 6);
  await learnNames([...cast, ...directors(m)], key, names, atOnce);
  return {
    movie: fromDetails(m),
    plot: m.overview?.trim() ?? '',
    cast: cast.map((a) => toActor(a, names)),
    director: directors(m).map((c) => names.get(c.id)).join(', '),
  };
}

export const checkKey = (key: string) => get('/configuration', {}, key).then(() => true);

/** TMDB gives bare file names ("/abc.jpg"); anything else is already an address. */
export const posterUrl = (path: string | undefined | null, size: 'w185' | 'w342' | 'w500' | 'h632' = 'w342') =>
  !path ? null : /^\/[\w-]+\.\w+$/.test(path) ? `https://image.tmdb.org/t/p/${size}${path}` : path;
