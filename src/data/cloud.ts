import { initializeApp } from 'firebase/app';
import {
  connectAuthEmulator, getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User,
} from 'firebase/auth';
import {
  Bytes, clearIndexedDbPersistence, collection, connectFirestoreEmulator, deleteField, doc, FieldPath, getDoc, getDocFromCache, initializeFirestore,
  onSnapshot, persistentLocalCache, persistentMultipleTabManager, setDoc, terminate, waitForPendingWrites, writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { FIREBASE } from '../config';
import type { Actor, Entry, Mark, Marks, Settings } from '../lib/types';
import type { PhotoWrites, Repo, Snapshot } from './repo';

const app = initializeApp(FIREBASE!);
const auth = getAuth(app);
auth.languageCode = 'ko';
const fs = initializeFirestore(app, {
  ignoreUndefinedProperties: true,
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

const emulator = import.meta.env.VITE_FIREBASE_EMULATOR?.split(':');
if (emulator) {
  connectAuthEmulator(auth, `http://${emulator[0]}:${emulator[1]}`, { disableWarnings: true });
  connectFirestoreEmulator(fs, emulator[0]!, +emulator[2]!);
}

export const watchUser = (on: (u: User | null) => void) => onAuthStateChanged(auth, on);

export const signIn = () => {
  const google = new GoogleAuthProvider();
  google.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(auth, google);
};

/** Signs out and nothing else, so that another account can be tried straight away. */
export const dropUser = () => signOut(auth);

/** Resolves once every record written here has reached the server. */
export const allSent = () => waitForPendingWrites(fs);

/** Signs out and removes the copy of the records kept on this device. */
export async function leave() {
  await signOut(auth);
  await terminate(fs);
  await clearIndexedDbPersistence(fs).catch(() => undefined);
}

/** What was said about films is spread over this many documents: one that changes is sent whole to every device. */
const SHARDS = 16;

/**
 * Records under users/{uid}. Writes are not awaited: Firestore keeps them on the device at once
 * and sends them when there is a connection, and the promise would only settle after that.
 */
export class CloudRepo implements Repo {
  private fail: (e: unknown) => void = () => undefined;
  private readonly db: Firestore = fs;

  constructor(private readonly uid: string) {}

  private at = (...path: [string, string]) => doc(this.db, 'users', this.uid, ...path);

  watch(onData: (s: Snapshot) => void, onError: (e: unknown) => void) {
    this.fail = onError;
    let entries: Entry[] | null = null;
    let settings: Settings | null = null;
    let marks: Marks | null = null;
    const push = () => entries && settings && onData({ entries, settings, marks });
    const stops = [
      onSnapshot(collection(this.db, 'users', this.uid, 'entries'), (s) => {
        entries = s.docs.map((d) => d.data() as Entry);
        push();
      }, onError),
      onSnapshot(this.at('meta', 'settings'), (d) => {
        settings = (d.data() as Settings | undefined) ?? {};
        push();
      }, onError),
      onSnapshot(collection(this.db, 'users', this.uid, 'marks'), (s) => {
        marks = Object.assign({}, ...s.docs.map((d) => d.data())) as Marks;
        push();
      }, onError),
    ];
    return () => stops.forEach((stop) => stop());
  }

  async save(entries: Entry[], photos: PhotoWrites = {}) {
    for (const [id, blob] of Object.entries(photos)) {
      // Photos go one by one: a batch may not exceed 10 MB.
      const b = writeBatch(this.db);
      if (blob) b.set(this.at('photos', id), { type: blob.type, data: Bytes.fromUint8Array(new Uint8Array(await blob.arrayBuffer())) });
      else b.delete(this.at('photos', id));
      b.commit().catch(this.fail);
    }
    const b = writeBatch(this.db);
    for (const e of entries) b.set(this.at('entries', e.id), e);
    b.commit().catch(this.fail);
  }

  async addCasts(casts: { id: string; cast: Actor[] }[]) {
    const b = writeBatch(this.db);
    for (const { id, cast } of casts) b.update(this.at('entries', id), { 'movie.cast': cast });
    // Not worth a message: it fails when a record was just deleted elsewhere, and the rest is done the next time.
    b.commit().catch(console.warn);
  }

  async remove(e: Entry) {
    const b = writeBatch(this.db);
    b.delete(this.at('entries', e.id));
    b.delete(this.at('photos', `${e.id}-ticket`));
    b.delete(this.at('photos', `${e.id}-cover`));
    b.commit().catch(this.fail);
  }

  async photo(id: string) {
    const ref = this.at('photos', id);
    const d = await getDocFromCache(ref).catch(() => getDoc(ref));
    const p = d.data() as { type: string; data: Bytes } | undefined;
    return p ? new Blob([p.data.toUint8Array() as BlobPart], { type: p.type }) : null;
  }

  async saveSettings(s: Settings) {
    setDoc(this.at('meta', 'settings'), s).catch(this.fail);
  }

  async saveMarks(changes: Record<string, Mark | null>) {
    const parts = new Map<number, [string, Mark | null][]>();
    for (const c of Object.entries(changes)) parts.set(+c[0] % SHARDS, [...(parts.get(+c[0] % SHARDS) ?? []), c]);
    const b = writeBatch(this.db);
    for (const [n, part] of parts) {
      // Each film is a field of its own, so that two devices can change different films at once.
      b.set(
        this.at('marks', `${n}`),
        Object.fromEntries(part.map(([id, m]) => [id, m ?? deleteField()])),
        { mergeFields: part.map(([id]) => new FieldPath(id)) },
      );
    }
    b.commit().catch(this.fail);
  }
}
