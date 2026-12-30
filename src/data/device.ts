import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Actor, Entry, Settings } from '../lib/types';
import type { PhotoWrites, Repo, Snapshot } from './repo';

interface Schema extends DBSchema {
  entries: { key: string; value: Entry };
  /** Bytes, not Blobs: Blobs in IndexedDB have been lost by browsers before. */
  photos: { key: string; value: { bytes: ArrayBuffer; type: string } };
  meta: { key: string; value: Settings };
}

let opening: Promise<IDBPDatabase<Schema>> | null = null;
const db = () =>
  (opening ??= openDB<Schema>('my-movies', 1, {
    upgrade(d) {
      d.createObjectStore('entries', { keyPath: 'id' });
      d.createObjectStore('photos');
      d.createObjectStore('meta');
    },
  }));

export class DeviceRepo implements Repo {
  private report: ((s: Snapshot) => void) | null = null;

  async read(): Promise<Snapshot> {
    const d = await db();
    const [entries, settings] = await Promise.all([d.getAll('entries'), d.get('meta', 'settings')]);
    return { entries, settings: settings ?? {} };
  }

  watch(onData: (s: Snapshot) => void, onError: (e: unknown) => void) {
    this.report = onData;
    this.refresh().catch(onError);
    return () => {
      this.report = null;
    };
  }

  private async refresh() {
    const s = await this.read();
    this.report?.(s);
  }

  async save(entries: Entry[], photos: PhotoWrites = {}) {
    const ready = await Promise.all(
      Object.entries(photos).map(async ([id, blob]) => [id, blob && { bytes: await blob.arrayBuffer(), type: blob.type }] as const),
    );
    const tx = (await db()).transaction(['entries', 'photos'], 'readwrite');
    for (const e of entries) void tx.objectStore('entries').put(e);
    for (const [id, p] of ready) void (p ? tx.objectStore('photos').put(p, id) : tx.objectStore('photos').delete(id));
    await tx.done;
    await this.refresh();
  }

  async addCasts(casts: { id: string; cast: Actor[] }[]) {
    const tx = (await db()).transaction('entries', 'readwrite');
    for (const { id, cast } of casts) {
      const e = await tx.store.get(id);
      if (e) void tx.store.put({ ...e, movie: { ...e.movie, cast } });
    }
    await tx.done;
    await this.refresh();
  }

  async remove(e: Entry) {
    const tx = (await db()).transaction(['entries', 'photos'], 'readwrite');
    void tx.objectStore('entries').delete(e.id);
    void tx.objectStore('photos').delete(`${e.id}-ticket`);
    void tx.objectStore('photos').delete(`${e.id}-cover`);
    await tx.done;
    await this.refresh();
  }

  async photo(id: string) {
    const p = await (await db()).get('photos', id);
    return p ? new Blob([p.bytes], { type: p.type }) : null;
  }

  async saveSettings(s: Settings) {
    await (await db()).put('meta', s, 'settings');
    await this.refresh();
  }

  /** Empties the device copy once its records are safely in the cloud. */
  async clear() {
    const tx = (await db()).transaction(['entries', 'photos', 'meta'], 'readwrite');
    void tx.objectStore('entries').clear();
    void tx.objectStore('photos').clear();
    void tx.objectStore('meta').clear();
    await tx.done;
  }
}
