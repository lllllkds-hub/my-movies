import { notify } from '../lib/notice';
import { movieCast, TmdbError } from '../lib/tmdb';
import { addCasts, data } from './store';

/** Films asked about at a time, and people. TMDB turns away more than about 40 requests a second. */
const AT_ONCE = 8;

let busy = false;
/** The key that just failed; nothing more is asked with it for a while. */
let resting: string | null = null;
/** Films that need no second look before the app is opened again. */
const asked = new Set<number>();

/** The films whose cast nobody has looked up yet. */
const missing = () => [
  ...new Set(data.get().entries.flatMap(({ movie: { tmdbId, cast } }) => (tmdbId && !cast && !asked.has(tmdbId) ? [tmdbId] : []))),
];

async function fill() {
  const { phase, settings } = data.get();
  const key = settings.tmdbKey;
  if (busy || phase !== 'ready' || !key || key === resting || !missing().length) return;
  busy = true;
  let done = 0;
  try {
    const names = new Map(data.get().entries.flatMap((e) => (e.movie.cast ?? []).map((a) => [a.id, a.name] as const)));
    for (let ids = missing().slice(0, AT_ONCE); ids.length; ids = missing().slice(0, AT_ONCE)) {
      const casts = await movieCast(ids, key, names, AT_ONCE);
      for (const id of ids) asked.add(id);
      await addCasts(casts);
      done += casts.size;
    }
    resting = null;
  } catch (e) {
    if (!(e instanceof TmdbError)) console.error(e);
    resting = key;
    // A wrong key stays wrong; a lost connection or too many requests pass.
    if (!(e instanceof TmdbError && e.problem === 'key')) setTimeout(() => ((resting = null), void fill()), 60_000);
  } finally {
    busy = false;
  }
  if (done >= 5) notify(`지금까지 기록한 영화 ${done}편에 출연 배우를 채웠어요`);
}

/** Looks up the cast of every recorded film, the ones recorded long ago included, whenever one lacks it. */
export function keepCasts() {
  data.follow(() => void fill());
  addEventListener('online', () => ((resting = null), void fill()));
}
