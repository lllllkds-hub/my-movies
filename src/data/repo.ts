import type { Actor, Entry, Mark, Marks, Settings } from '../lib/types';

export interface Snapshot {
  entries: Entry[];
  settings: Settings;
  /** Null until they are loaded, which must not hold up the calendar. */
  marks: Marks | null;
}

/** Photos to write with an entry: photo id to image, or null to delete it. */
export type PhotoWrites = Record<string, Blob | null>;

/** Where records live. The app talks only to this, so device and cloud storage are interchangeable. */
export interface Repo {
  /** Reports the full data now and after every change; returns a stop function. */
  watch(onData: (s: Snapshot) => void, onError: (e: unknown) => void): () => void;
  save(entries: Entry[], photos?: PhotoWrites): Promise<void>;
  /** Adds the cast to films already recorded and touches nothing else: not a change made meanwhile, nor a record deleted elsewhere. */
  addCasts(casts: { id: string; cast: Actor[] }[]): Promise<void>;
  remove(entry: Entry): Promise<void>;
  photo(id: string): Promise<Blob | null>;
  saveSettings(s: Settings): Promise<void>;
  /** Notes what was said about films; null takes it back. The other films stay as they are. */
  saveMarks(changes: Record<string, Mark | null>): Promise<void>;
}

/** What the second place lacks or has in an older version. */
export const newerMarks = (from: Marks, than: Marks): Marks =>
  Object.fromEntries(Object.entries(from).filter(([id, m]) => (than[id]?.updatedAt ?? -1) < m.updatedAt));

/** Copies everything from one place to the other; the newer version of a record wins. */
export async function mergeInto(from: { entries: Entry[]; photo: Repo['photo'] }, to: Pick<Repo, 'save'>, existing: Entry[]) {
  const have = new Map(existing.map((e) => [e.id, e.updatedAt]));
  const fresh = from.entries.filter((e) => (have.get(e.id) ?? -1) < e.updatedAt);
  for (let i = 0; i < fresh.length; i += 20) {
    const part = fresh.slice(i, i + 20);
    const photos: PhotoWrites = {};
    for (const e of part) {
      for (const kind of ['ticket', 'cover'] as const) {
        if (!e[kind]) continue;
        const id = `${e.id}-${kind}`;
        const blob = await from.photo(id);
        if (blob) photos[id] = blob;
      }
    }
    await to.save(part, photos);
  }
  return fresh.length;
}
