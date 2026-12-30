import { useEffect, useState } from 'react';
import { actors } from '../lib/cast';
import { createStore, local } from '../lib/create-store';
import { notify } from '../lib/notice';
import { byDirector, expect, learn, liking, starsGiven, suggest, type Film, type Opinion, type Source, type Suggestion, type Taste } from '../lib/suggest';
import {
  eachOf, filmAndNext, filmPage, filmsBy, filmsWith, genreNames, patiently, posterUrl, praised, TmdbError, type FilmPage, type Genres, type TmdbProblem,
} from '../lib/tmdb';
import type { Entry, Mark, Marks, Verdict } from '../lib/types';
import { ADVICE, data, saveMarks } from './store';

/** Requests at a time. TMDB turns away more than about 40 a second. */
const AT_ONCE = 6;
/** Requests after which the ranking is worked out again; the first film shows after the first round. */
const ROUND = 24;
/** Requests each time the tab is opened. What is missing then comes the next time. */
const MOST = 450;
/** Films whose neighbours and directors are looked up, the strongest opinions first. More of them hardly change the result. */
const STRONGEST = 225;
/** Actors whose other films are looked up. */
const ACTORS = 6;
const DAY = 86_400_000;
const FRESH = 14 * DAY;
/** Minutes. Among the films of a director are the short ones they began with, which are not what I look for. */
const SHORT = 40;

/** What TMDB said, kept on this device. */
interface Answers {
  genres: Genres;
  films: Record<string, Film>;
  /** Films by what brought them up: "m12" next to film 12, "a34" with actor 34, "d56" by director 56, "w1" and "k1" the best of all and of Korea. */
  lists: Record<string, List>;
}
interface List {
  at: number;
  ids: number[];
  /** Next to a film: who directed that film. */
  by?: number[];
  /** By a director: their name. */
  name?: string;
}
let told: Answers | null = null;
const answers = () => (told ??= local.read<Answers>(ADVICE) ?? { genres: {}, films: {}, lists: {} });

export const advice = createStore({
  /** False until the first round of answers is in. */
  ready: false,
  problem: null as TmdbProblem | null,
  /** 0 to 1, while the first round is on its way. */
  progress: 0,
  taste: null as Taste | null,
  /** The films behind it: how many, my mean and that of TMDB's users. */
  compared: { films: 0, mine: 0, theirs: 0 },
  list: [] as Suggestion[],
  /** The same for the films kept for later. */
  later: new Map<number, Suggestion>(),
  /** The film on the card. It stays there while better ones are still being found. */
  card: null as Suggestion | null,
  /** True once the film on the card was seen, and stars can be given. */
  rating: false,
  /** The latest decisions, for taking them back. */
  past: [] as { card: Suggestion; before: Mark | null }[],
});

const idOf = (f: Film) => f.movie.tmdbId!;
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);

/* ---------- Asking TMDB ---------- */

/** My films by how much they say about my taste: the loved ones first, then the disliked ones, then the rest. */
function strongest(entries: Entry[], marks: Marks): number[] {
  const rated = [...starsGiven(entries, marks)].filter(([, g]) => g.stars > 0);
  const mid = mean(rated.map(([, g]) => g.stars));
  const far = (stars: number) => Math.abs(stars - mid);
  return rated.sort(([, a], [, b]) => far(b.stars) - far(a.stars) || b.stars - a.stars).map(([id]) => id);
}

/** The actors whose films I like, met in at least two of them. */
function favourites(entries: Entry[]) {
  return actors(entries.filter((e) => e.rating > 0 && e.movie.tmdbId))
    .filter((m) => m.films.length > 1)
    .slice(0, 20)
    .map((m) => ({ ...m, stars: mean(m.films.map((e) => e.rating)) }))
    .sort((a, b) => b.stars * Math.log1p(b.films.length) - a.stars * Math.log1p(a.films.length))
    .slice(0, ACTORS);
}

/** What is still to be asked, the most useful first. */
function missing(): string[] {
  const { entries, marks } = data.get();
  const { lists, films } = answers();
  const mine = strongest(entries, marks!);
  const near = mine.slice(0, STRONGEST).map((id) => `m${id}`);
  const directors = new Set(near.flatMap((k) => lists[k]?.by ?? []));
  const people = [...[...directors].map((id) => `d${id}`), ...favourites(entries).map((f) => `a${f.actor.id}`)];
  const wanted = [
    'w1', 'k1', ...near.slice(0, ROUND - 2), ...people, ...near.slice(ROUND - 2), 'k2', 'w2', 'k3', 'w3',
    // The votes for my other films are needed to compare us.
    ...mine.slice(STRONGEST).filter((id) => !films[id] && !marks![id]).map((id) => `m${id}`),
  ];
  // Answers from before directors counted do not tell them.
  return wanted.filter((k) => (lists[k]?.at ?? 0) < Date.now() - FRESH || (k[0] === 'm' && !lists[k]!.by));
}

async function look(what: string, key: string) {
  const t = answers();
  const n = +what.slice(1);
  let at = Date.now();
  let found: Film[];
  let more: Pick<List, 'by' | 'name'> = {};
  try {
    found = await patiently(async () => {
      if (what[0] === 'a') return filmsWith(n, key, t.genres);
      if (what[0] === 'd') {
        const { name, films } = await filmsBy(n, key, t.genres);
        more = { name };
        return films;
      }
      if (what[0] !== 'm') return praised(what[0] === 'k', n, key, t.genres);
      const { film, next, by } = await filmAndNext(n, key, t.genres);
      t.films[n] = film;
      more = { by };
      return next;
    });
  } catch (e) {
    if (!(e instanceof TmdbError && e.problem === 'other')) throw e;
    // A film that TMDB took out, or a bad moment: worth another try tomorrow.
    found = [];
    more = what[0] === 'm' ? { by: [] } : {};
    at -= FRESH - DAY;
  }
  for (const f of found) t.films[idOf(f)] ??= f;
  t.lists[what] = { at, ids: found.map(idOf), ...more };
}

let busy = false;
let left = 0;

async function fill() {
  const { settings, marks } = data.get();
  const key = settings.tmdbKey;
  if (busy || !key || !marks) return;
  busy = true;
  let asked = false;
  advice.set({ problem: null });
  try {
    const t = answers();
    // What was found before is enough to start with.
    if (Object.keys(t.lists).length) rank();
    if (!Object.keys(t.genres).length) t.genres = await patiently(() => genreNames(key));
    for (let next = missing(); next.length && left > 0; next = missing()) {
      const round = next.slice(0, Math.min(ROUND, left));
      left -= round.length;
      asked = true;
      let done = 0;
      await eachOf(round, AT_ONCE, async (what) => {
        await look(what, key);
        if (!advice.get().ready) advice.set({ progress: ++done / round.length });
      });
      rank();
    }
  } catch (e) {
    if (!(e instanceof TmdbError)) console.error(e);
    if (asked) rank();
    advice.set({ problem: e instanceof TmdbError ? e.problem : 'other' });
  } finally {
    busy = false;
    if (asked) keep();
  }
}

/** Stores the answers that are still of use. */
function keep() {
  const t = answers();
  const lists = Object.fromEntries(Object.entries(t.lists).filter(([, l]) => l.at > Date.now() - 3 * FRESH));
  const used = new Set([...Object.values(lists).flatMap((l) => l.ids), ...starsGiven(data.get().entries, {}).keys()]);
  told = { genres: t.genres, lists, films: Object.fromEntries(Object.entries(t.films).filter(([id]) => used.has(+id))) };
  local.write(ADVICE, told);
}

/* ---------- Ranking ---------- */

function rank() {
  const { entries, marks } = data.get();
  if (!marks) return;
  const { films, lists } = answers();
  /** A film of mine with its votes, once they are known. */
  const withVotes = (id: number): Film | null => marks[id] ?? films[id] ?? null;
  const given = starsGiven(entries, marks);
  const rated = new Map([...given].flatMap(([id, g]) => (g.stars && withVotes(id) ? [[id, { ...g, film: withVotes(id)! }] as const] : [])));
  const mine: Opinion[] = [...rated.values()].map(({ film, stars }) => ({ film, stars }));
  const mid = mine.length ? mean(mine.map((o) => o.stars)) : 3.5;
  // Not interested says less than stars do, and nothing about how good the film is.
  const refused = Object.values(marks).filter((m) => m.verdict === 'no' && !given.has(m.movie.tmdbId!));
  const taste = learn([...mine, ...refused.map((film) => ({ film, stars: mid - 1, weight: 0.5 }))]);

  const listOf = (k: string) => (lists[k]?.ids ?? []).flatMap((id) => films[id] ?? []);
  const directed = new Map<number, Film[]>();
  for (const [id, { film }] of rated) for (const d of lists[`m${id}`]?.by ?? []) directed.set(d, [...(directed.get(d) ?? []), film]);
  const sources: Source[] = [
    ...[...rated].filter(([id]) => lists[`m${id}`]).map(([id, { film, movie, stars }]) => ({
      key: `m${id}`, over: stars - expect(taste, film), liking: liking(taste, stars), films: listOf(`m${id}`), movie, stars,
    })),
    ...favourites(entries).map(({ actor, films: met, stars }) => {
      const over = met.flatMap((e) => (rated.has(e.movie.tmdbId!) ? [e.rating - expect(taste, rated.get(e.movie.tmdbId!)!.film)] : []));
      return { key: `a${actor.id}`, over: over.reduce((a, b) => a + b, 0) / (over.length + 1), liking: liking(taste, stars), films: listOf(`a${actor.id}`), actor, stars };
    }),
    ...[...directed].flatMap(([d, mine]) => {
      const made = lists[`d${d}`];
      if (!made?.name) return [];
      // Hardly anyone voted on some of my films, which keeps them off the list.
      const all = new Map([...listOf(`d${d}`), ...mine].map((f) => [idOf(f), f]));
      return byDirector(taste, d, made.name, [...all.values()], rated) ?? [];
    }),
    { key: 'best', over: 0, liking: 0, films: ['w1', 'k1', 'w2', 'k2', 'w3', 'k3'].flatMap(listOf) },
  ];
  const all = suggest(taste, sources, new Set([...given.keys(), ...refused.map(idOf)]));
  const list = all.filter((s) => !marks[idOf(s)]);
  const { card, rating } = advice.get();
  const known = mine.filter((o) => o.film.votes >= 10);
  /** Decided on somewhere else in the meantime. */
  const gone = card && !rating && (marks[idOf(card)] || given.has(idOf(card)));
  advice.set({
    ready: true,
    taste,
    compared: { films: known.length, mine: mean(known.map((o) => o.stars)), theirs: mean(known.map((o) => o.film.vote / 2)) },
    list,
    later: new Map(all.filter((s) => marks[idOf(s)]).map((s) => [idOf(s), s])),
  });
  if (!card || gone) draw();
  else prepare();
}

/** Films of mine it takes before a guess says more than the votes do. */
export const ENOUGH = 5;

/** What a film would probably get from me, wherever it came from. */
export function guessFor(film: Film): Suggestion | null {
  const { taste, later, list, card } = advice.get();
  const id = idOf(film);
  const found = later.get(id) ?? (card && idOf(card) === id ? card : list.find((s) => idOf(s) === id));
  if (found || !taste) return found ?? null;
  return { ...film, guess: Math.max(0.5, Math.min(5, expect(taste, film))), because: [] };
}

/* ---------- The card ---------- */

/** The best films left. What brought up the last two takes a rest, so that one film or director does not bring ten of a kind in a row. */
function upNext(): Suggestion[] {
  const { list, card, past } = advice.get();
  const shown = past.map((p) => p.card);
  if (card && shown.at(-1) !== card) shown.push(card);
  const over = new Set(shown.map(idOf));
  const reason = (s: Suggestion) => s.because[0]?.key ?? 'best';
  const tired = shown.slice(-2).map(reason);
  const best = list.filter((s) => !over.has(idOf(s)) && (loaded.get(idOf(s))?.movie.runtime ?? SHORT) >= SHORT).slice(0, 12);
  return [...best.filter((s) => !tired.includes(reason(s))), ...best.filter((s) => tired.includes(reason(s)))];
}

function draw() {
  const next = upNext();
  // A director's film may turn out to be a short one. Until its page is here, another goes first.
  const sure = next.find((s) => loaded.has(idOf(s)) || !s.because.some((x) => x.director));
  advice.set({ card: sure ?? next[0] ?? null, rating: false });
  prepare();
}

/** Loads the card's film and the ones likely to follow it. */
function prepare() {
  const { card } = advice.get();
  for (const s of [...(card ? [card] : []), ...upNext().slice(0, 4)]) {
    void filmInfo(idOf(s)).catch(() => undefined);
    const src = posterUrl(s.movie.poster, 'w500');
    if (src?.startsWith('https:')) Object.assign(new Image(), { crossOrigin: 'anonymous', src });
  }
}

const save = (changes: Record<string, Mark | null>) =>
  saveMarks(changes).catch((e) => {
    console.error(e);
    notify('저장하지 못했어요. 잠시 뒤에 다시 눌러 주세요.');
  });

/** Says something about a film, or takes it back with null. */
export function mark(film: Film, verdict: Verdict | null, stars = 0) {
  const { cast: _, ...movie } = film.movie;
  const { vote, votes } = film;
  void save({ [idOf(film)]: verdict && { movie, verdict, rating: stars, vote, votes, updatedAt: Date.now() } });
}

/** Answers the card. A film that was seen stays for its stars. */
export function decide(verdict: Verdict) {
  const { card, past } = advice.get();
  if (!card) return;
  advice.set({ past: [...past, { card, before: data.get().marks?.[idOf(card)] ?? null }].slice(-40), rating: verdict === 'seen' });
  mark(card, verdict);
  if (verdict !== 'seen') draw();
}

export function rate(stars: number) {
  const { card } = advice.get();
  if (card && stars) mark(card, 'seen', stars);
  draw();
}

/** Brings back the film decided on last. */
export function undo() {
  const { past } = advice.get();
  const last = past.at(-1);
  if (!last) return;
  // The mark is gone before the card is back: a film that has one would be taken off it.
  void save({ [idOf(last.card)]: last.before }).then(() => advice.set({ card: last.card, rating: false }));
  advice.set({ past: past.slice(0, -1) });
}

/* ---------- What is known about one film ---------- */

const pages = new Map<number, Promise<FilmPage>>();
const loaded = new Map<number, FilmPage>();
/** Korean names of actors and directors, by number. */
const names = new Map<number, string>();

function filmInfo(id: number): Promise<FilmPage> {
  let p = pages.get(id);
  if (!p) {
    if (!names.size) for (const e of data.get().entries) for (const a of e.movie.cast ?? []) names.set(a.id, a.name);
    for (const [k, { name }] of Object.entries(answers().lists)) if (name) names.set(+k.slice(1), name);
    p = patiently(() => filmPage(id, data.get().settings.tmdbKey ?? '', names, AT_ONCE));
    p.then((page) => loaded.set(id, page), () => pages.delete(id));
    pages.set(id, p);
  }
  return p;
}

/** Plot, cast and running time, as soon as they are there. */
export function useFilmInfo(id: number): FilmPage | null {
  const [, again] = useState(0);
  useEffect(() => {
    if (loaded.has(id)) return;
    let live = true;
    filmInfo(id).then(() => live && again((n) => n + 1), () => undefined);
    return () => {
      live = false;
    };
  }, [id]);
  return loaded.get(id) ?? null;
}

/* ---------- Keeping up ---------- */

let last: { entries: Entry[]; marks: Marks | null; key: string | undefined } | null = null;

/** Works everything out again when a record, a mark or the key has changed. */
function follow() {
  const { entries, marks, settings } = data.get();
  if (!marks || (last && last.entries === entries && last.marks === marks && last.key === settings.tmdbKey)) return;
  last = { entries, marks, key: settings.tmdbKey };
  if (!settings.tmdbKey) return;
  if (advice.get().ready) rank();
  void fill();
}

/** Starts, or starts again, when the tab is opened. */
export function openAdvice() {
  left = MOST;
  if (!last) {
    last = { entries: [], marks: null, key: undefined };
    data.follow(follow);
    addEventListener('online', () => void fill());
  }
  follow();
  void fill();
}
