import { PREVIEW } from '../config';
import { createStore, local } from '../lib/create-store';
import type { Choice } from '../lib/cup';
import { CUPS } from './store';

/** A ranking that is being made: the order that stands already, the films that join it, and my choices so far. */
export interface Cup {
  order: number[];
  films: number[];
  choices: Choice[];
}

/** By year. One that is not finished waits on this device. */
export const cups = createStore<{ of: Record<number, Cup> }>({ of: local.read(CUPS) ?? {} });

export function keepCup(year: number, cup: Cup | null) {
  const { [year]: _, ...others } = cups.get().of;
  const of = cup ? { ...others, [year]: cup } : others;
  cups.set({ of });
  if (!PREVIEW) local.write(CUPS, Object.keys(of).length ? of : null);
}
