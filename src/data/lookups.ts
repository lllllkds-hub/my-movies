import { createStore, local } from '../lib/create-store';
import type { ByFilm } from '../lib/directors';
import { notify } from '../lib/notice';
import { movieCast, movieDirectors, movieOpenings, TmdbError } from '../lib/tmdb';
import { topTen } from '../lib/top';
import type { Actor } from '../lib/types';
import { addCasts, data, DIRECTORS, OPENINGS } from './store';

/** Requests at a time. TMDB turns away more than about 40 a second. */
const AT_ONCE = 8;

/** Something to look up in the background for every film that lacks it. */
interface Job {
  /** The films that lack it, by TMDB number. */
  missing(): number[];
  /** How many of them make one round. */
  round: number;
  /** Looks them up and returns how many TMDB knew. */
  look(ids: number[], key: string): Promise<number>;
  /** Found since the last message. */
  done: number;
  /** The message when all is found. Without one it is done quietly. */
  say?(done: number): string;
}

/** Korean names found so far, by person. */
const names = new Map<number, string>();
const unique = (ids: (number | null)[]) => [...new Set(ids)].filter((id) => id !== null);

/* ---------- Who acts in the recorded films: kept with the records ---------- */

/** Films that need no second look before the app is opened again. */
const played = new Set<number>();

const casts: Job = {
  missing: () => unique(data.get().entries.filter((e) => !e.movie.cast).map((e) => e.movie.tmdbId)).filter((id) => !played.has(id)),
  round: AT_ONCE,
  async look(ids, key) {
    const found = await movieCast(ids, key, names, AT_ONCE);
    for (const id of ids) played.add(id);
    await addCasts(found);
    return found.size;
  },
  done: 0,
  say: (n) => `지금까지 기록한 영화 ${n}편에 출연 배우를 채웠어요`,
};

/* ---------- Who directed the films seen so far: kept on this device ---------- */

/** What TMDB said. It can be asked again at any time, so the records stay as they are. */
interface Known {
  /** Directors by film, both by their numbers. */
  films: Record<string, number[]>;
  people: Record<string, Omit<Actor, 'id'>>;
}
const known: Known = { films: {}, people: {}, ...local.read<Partial<Known>>(DIRECTORS) };
/** Films without a director at TMDB. They are looked up again when the app is opened the next time. */
const nobody = new Set<number>();
function byFilm(): ByFilm {
  const found = new Map<number, Actor[]>([...nobody].map((film) => [film, []]));
  for (const [film, ids] of Object.entries(known.films)) found.set(+film, ids.flatMap((id) => (known.people[id] ? [{ id, ...known.people[id] }] : [])));
  return found;
}

export const directors = createStore({
  /** Missing while a film was not looked up yet, empty when TMDB knows nobody. */
  of: byFilm(),
  asking: false,
});

const directing: Job = {
  missing() {
    const { entries, marks } = data.get();
    const recorded = [...entries].sort((a, b) => b.date.localeCompare(a.date)).map((e) => e.movie.tmdbId);
    const undated = Object.values(marks ?? {}).filter((m) => m.verdict === 'seen').map((m) => m.movie.tmdbId);
    return unique([...recorded, ...undated]).filter((id) => !known.films[id] && !nobody.has(id));
  },
  round: 3 * AT_ONCE,
  async look(ids, key) {
    if (!directors.get().asking) directors.set({ asking: true });
    const found = await movieDirectors(ids, key, names, AT_ONCE);
    for (const id of ids) if (!found.has(id)) nobody.add(id);
    for (const [film, people] of found) {
      known.films[film] = people.map((p) => p.id);
      for (const { id, ...person } of people) known.people[id] = person;
    }
    local.write(DIRECTORS, known);
    directors.set({ of: byFilm() });
    return found.size;
  },
  done: 0,
  say: (n) => `본 영화 ${n.toLocaleString()}편의 감독을 확인했어요. 통계에서 볼 수 있어요.`,
};

/* ---------- When the films with stars opened in Korea: kept on this device ---------- */

/** The year for each film, 0 when TMDB does not know it. */
const opened: Record<string, number> = local.read(OPENINGS) ?? {};
/** Films without a year are looked up once more each time the app is opened. */
const again = new Set(Object.keys(opened).filter((id) => !opened[id]).map(Number));
const yearsByFilm = () => new Map(Object.entries(opened).map(([id, year]) => [+id, year || null]));

export const openings = createStore({
  /** Missing while a film was not looked up yet, null when TMDB does not know the year. */
  of: yearsByFilm(),
  asking: false,
});

/** The year whose films are to be ranked. Only its films are looked up, and those of the few years before. */
let wanted = 0;

const opening: Job = {
  missing() {
    const { entries, marks } = data.get();
    return wanted && marks ? [...topTen(entries, marks, openings.get().of, wanted).unsure, ...again] : [];
  },
  round: 3 * AT_ONCE,
  async look(ids, key) {
    for (const [id, year] of await movieOpenings(ids, key, AT_ONCE)) {
      opened[id] = year ?? 0;
      again.delete(id);
    }
    local.write(OPENINGS, opened);
    openings.set({ of: yearsByFilm() });
    return ids.length;
  },
  done: 0,
};

/** Finds out which films opened in this year. */
export function wantOpenings(year: number) {
  wanted = year;
  // Another lookup that still runs takes this one in next.
  if (busy && opening.missing().length) openings.set({ asking: true });
  void fill();
}

/* ---------- Keeping up ---------- */

let busy = false;
/** The key that just failed; nothing more is asked with it for a while. */
let resting: string | null = null;
/** The page that waits for the openings is open right now, so they go first. */
const next = () => [opening, casts, directing].find((j) => j.missing().length);

async function fill() {
  const { phase, settings, entries } = data.get();
  const key = settings.tmdbKey;
  if (busy || phase !== 'ready' || !key || key === resting || !next()) return;
  busy = true;
  for (const e of entries) for (const a of e.movie.cast ?? []) names.set(a.id, a.name);
  for (const [id, { name }] of Object.entries(known.people)) names.set(+id, name);
  if (opening.missing().length) openings.set({ asking: true });
  try {
    for (let job = next(); job; job = next()) {
      job.done += await job.look(job.missing().slice(0, job.round), key);
      if (job.missing().length) continue;
      if (job.say && job.done >= 5) notify(job.say(job.done));
      job.done = 0;
    }
    resting = null;
  } catch (e) {
    if (!(e instanceof TmdbError)) console.error(e);
    resting = key;
    // A wrong key stays wrong; a lost connection or too many requests pass.
    if (!(e instanceof TmdbError && e.problem === 'key')) setTimeout(() => ((resting = null), void fill()), 60_000);
  } finally {
    busy = false;
    for (const s of [directors, openings]) if (s.get().asking) s.set({ asking: false });
  }
}

/** Looks up the cast and the directors of every film seen, however long ago, whenever one lacks them. */
export function keepLookedUp() {
  data.follow(() => void fill());
  addEventListener('online', () => ((resting = null), void fill()));
}
