import { filmKey } from './stats';
import type { Actor, Entry } from './types';

export interface Met {
  actor: Actor;
  /** One record for each film: a film seen twice is still one film. */
  films: Entry[];
}

/** Everyone who acts in these films, the ones met in most of them first and the leads before the small parts. */
export function actors(list: Entry[]): Met[] {
  const films = new Map(list.map((e) => [filmKey(e.movie), e]));
  const met = new Map<number, Met & { billing: number }>();
  for (const entry of films.values()) {
    entry.movie.cast?.forEach((actor, i) => {
      const m = met.get(actor.id) ?? { actor, films: [], billing: 0 };
      // One film may lack the portrait that another has.
      met.set(actor.id, { actor: m.actor.photo ? m.actor : actor, films: [...m.films, entry], billing: m.billing + i });
    });
  }
  return [...met.values()].sort(
    (a, b) => b.films.length - a.films.length || a.billing - b.billing || a.actor.name.localeCompare(b.actor.name, 'ko'),
  );
}

/** Those met in more than one film. */
export const regulars = (list: Entry[]) => actors(list).filter((m) => m.films.length > 1);

export const withActor = (list: Entry[], id: number) => list.filter((e) => e.movie.cast?.some((a) => a.id === id));
