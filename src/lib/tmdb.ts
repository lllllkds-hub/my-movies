import { addDays } from './dates';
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
  offline: '인터넷에 연결되어 있지 않아 포스터를 찾을 수 없어요.',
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
}
interface RawDetails extends RawMovie {
  runtime: number | null;
  genres: { name: string }[];
  credits?: { crew: { job: string; name: string }[] };
}

interface RawActor {
  id: number;
  name: string;
  profile_path: string | null;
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
  const m = await get<RawDetails>(`/movie/${id}`, { append_to_response: 'credits' }, key, signal);
  return {
    tmdbId: m.id,
    title: m.title,
    ...(m.original_title !== m.title && { original: m.original_title }),
    ...(m.release_date && { year: +m.release_date.slice(0, 4) }),
    ...(m.runtime && { runtime: m.runtime }),
    ...(m.genres.length && { genres: m.genres.map((g) => g.name) }),
    ...(m.poster_path && { poster: m.poster_path }),
    ...directors(m),
  };
}

/** Every poster of a film, re-releases included: the Korean ones first, then those without words, then the rest. */
export async function moviePosters(id: number, key: string, signal?: AbortSignal): Promise<string[]> {
  const films = await sample();
  if (films) return films.posters(id);
  // Asked for in one language, TMDB leaves out the posters in all the others.
  const { posters } = await get<{ posters: RawPoster[] }>(`/movie/${id}/images`, { language: '' }, key, signal);
  const rank = (p: RawPoster) => (p.iso_639_1 === 'ko' ? 0 : p.iso_639_1 ? 2 : 1);
  return posters.sort((a, b) => rank(a) - rank(b)).map((p) => p.file_path);
}

const directors = (m: RawDetails) => {
  const names = m.credits?.crew.filter((c) => c.job === 'Director').map((c) => c.name) ?? [];
  return names.length ? { director: names.join(', ') } : {};
};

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
  /** A film or person that TMDB took out must not hold up the others. */
  const orNothing = (e: unknown) => {
    if (e instanceof TmdbError && e.problem === 'other') return null;
    throw e;
  };
  const casts = await Promise.all(films.map((id) => get<{ cast: RawActor[] }>(`/movie/${id}/credits`, {}, key).catch(orNothing)));
  // Someone with two parts is listed twice.
  const main = casts.map((c) => c && [...new Map(c.cast.map((a) => [a.id, a])).values()].slice(0, 10));
  for (const a of main.flat()) if (a && /[가-힣]/.test(a.name)) names.set(a.id, a.name);
  const foreign = [...new Map(main.flatMap((c) => c ?? []).filter((a) => !names.has(a.id)).map((a) => [a.id, a])).values()];
  for (let i = 0; i < foreign.length; i += atOnce) {
    await Promise.all(
      foreign.slice(i, i + atOnce).map(async (a) => {
        const p = await get<{ also_known_as?: string[] }>(`/person/${a.id}`, {}, key).catch(orNothing);
        names.set(a.id, koreanName(a.name, p?.also_known_as ?? []));
      }),
    );
  }
  return new Map(
    films.flatMap((id, i) =>
      main[i] ? [[id, main[i].map((a) => ({ id: a.id, name: names.get(a.id)!, ...(a.profile_path && { photo: a.profile_path }) }))] as const] : [],
    ),
  );
}

export const checkKey = (key: string) => get('/configuration', {}, key).then(() => true);

/** TMDB gives bare file names ("/abc.jpg"); anything else is already an address. */
export const posterUrl = (path: string | undefined | null, size: 'w185' | 'w342' | 'w500' | 'h632' = 'w342') =>
  !path ? null : /^\/[\w-]+\.\w+$/.test(path) ? `https://image.tmdb.org/t/p/${size}${path}` : path;
