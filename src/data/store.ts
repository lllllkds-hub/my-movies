import { useEffect, useState } from 'react';
import { FIREBASE } from '../config';
import { createStore, local } from '../lib/create-store';
import { ask, notify } from '../lib/notice';
import { photoId, type Actor, type Entry, type Mark, type Marks, type PhotoEdits, type PhotoKind, type Settings } from '../lib/types';
import { DeviceRepo } from './device';
import { mergeInto, newerMarks, type PhotoWrites, type Repo } from './repo';

export interface Account {
  name: string;
  email: string;
}

export const data = createStore({
  phase: 'loading' as 'loading' | 'ready',
  /** Where records are kept right now. */
  where: 'device' as 'device' | 'cloud' | 'sample',
  account: null as Account | null,
  entries: [] as Entry[],
  settings: {} as Settings,
  /** What was said about films that are not in the calendar. Null until they are loaded. */
  marks: null as Marks | null,
});

let repo: Repo;
let stop = () => {};

function trouble(e: unknown) {
  console.error(e);
  const code = (e as { code?: string })?.code ?? '';
  if (code === 'permission-denied') notify('이 계정으로는 저장할 수 없어요. 로그인한 계정을 확인해 주세요.');
  else if (code === 'resource-exhausted') notify('오늘 쓸 수 있는 무료 용량을 다 썼어요. 내일 다시 저장돼요.');
  else if ((e as { name?: string })?.name === 'QuotaExceededError') notify('저장 공간이 부족해요. 기기의 빈 공간을 확인해 주세요.');
  else notify('저장하지 못했어요. 잠시 뒤에 다시 시도해 주세요.');
}

function use(
  next: Repo,
  where: 'device' | 'cloud' | 'sample',
  account: Account | null,
  onFirst?: (entries: Entry[]) => void,
  onError: (e: unknown) => void = trouble,
) {
  stop();
  repo = next;
  let first = onFirst;
  data.set({ where, account, marks: null });
  stop = next.watch((s) => {
    data.set({ ...s, phase: 'ready' });
    first?.(s.entries);
    first = undefined;
  }, onError);
}

export async function start() {
  // Spelled out here rather than PREVIEW, so that the real build drops the sample data.
  if (import.meta.env.MODE === 'preview') {
    const { SampleRepo } = await import('../preview/sample');
    use(new SampleRepo(), 'sample', null);
    return;
  }
  const device = new DeviceRepo();
  if (!FIREBASE) return use(device, 'device', null);
  const cloud = await import('./cloud');
  cloud.watchUser((user) => {
    if (!user) return use(device, 'device', null);
    const to = new cloud.CloudRepo(user.uid);
    use(
      to,
      'cloud',
      { name: user.displayName ?? '', email: user.email ?? '' },
      (existing) => void moveUp(device, to, existing, cloud.allSent).catch(trouble),
      (e) => {
        if ((e as { code?: string })?.code !== 'permission-denied') return trouble(e);
        // The security rules do not know this address: go back to the records on this device.
        notify(`${user.email ?? '이 계정'}(으)로는 저장할 수 없어 로그아웃했어요. Firebase 규칙에 적은 주소와 같은지 확인해 주세요.`);
        void cloud.dropUser();
      },
    );
  });
}

/** The marks, as soon as they are there. */
const loadedMarks = () =>
  new Promise<Marks>((resolve) => {
    const look = () => {
      const { marks } = data.get();
      if (!marks) return;
      off();
      resolve(marks);
    };
    const off = data.follow(look);
    look();
  });

/** Moves what was recorded on this device before signing in up to the account. */
async function moveUp(device: DeviceRepo, to: Repo, existing: Entry[], allSent: () => Promise<void>) {
  const mine = await device.read();
  const settings = data.get().settings;
  // What the account has already stays as it is.
  if (Object.keys(mine.settings).some((k) => !(k in settings))) await to.saveSettings({ ...mine.settings, ...settings });
  const said = Object.keys(mine.marks).length > 0;
  if (!mine.entries.length && !said) return;
  const moved = await mergeInto({ ...mine, photo: (id) => device.photo(id) }, to, existing);
  if (said) await to.saveMarks(newerMarks(mine.marks, await loadedMarks()));
  // The device copy goes only after the server has everything.
  await allSent();
  await device.clear();
  if (moved) notify(`이 기기에 있던 기록 ${moved}편을 계정으로 옮겼어요.`);
}

/** True while Google's login window is open. */
export let signingIn = false;

export async function signIn() {
  const cloud = await import('./cloud');
  signingIn = true;
  try {
    await cloud.signIn();
  } catch (e) {
    const code = (e as { code?: string }).code ?? '';
    if (/popup-closed|cancelled-popup|user-cancelled/.test(code)) return;
    console.error(e);
    if (code === 'auth/popup-blocked') notify('로그인 창이 막혔어요. 브라우저에서 팝업을 허용해 주세요.');
    else if (code === 'auth/unauthorized-domain') notify('Firebase의 승인된 도메인에 이 주소를 추가해야 해요.');
    else if (/operation-not-allowed|configuration-not-found/.test(code)) notify('Firebase에서 Google 로그인을 먼저 켜 주세요.');
    else if (code === 'auth/network-request-failed') notify('인터넷 연결을 확인해 주세요.');
    else notify('로그인하지 못했어요. 잠시 뒤에 다시 시도해 주세요.');
  } finally {
    signingIn = false;
  }
}

export async function signOut() {
  const cloud = await import('./cloud');
  const sent = await Promise.race([cloud.allSent().then(() => true), new Promise<false>((r) => setTimeout(() => r(false), 3000))]);
  const ok = await ask(
    sent
      ? { title: '로그아웃할까요?', message: '기록은 계정에 그대로 남아 있어요. 다시 로그인하면 보여요.', confirm: '로그아웃' }
      : {
          title: '아직 올리지 못한 기록이 있어요',
          message: '지금 로그아웃하면 인터넷이 끊긴 동안 쓴 기록이 사라져요. 인터넷에 연결한 뒤 로그아웃해 주세요.',
          confirm: '그래도 로그아웃',
          danger: true,
        },
  );
  if (!ok) return;
  stop();
  local.close(ADVICE, DIRECTORS, OPENINGS, TAPES, CUPS);
  await cloud.leave();
  location.reload();
}

/** Where `suggest.ts`, `lookups.ts` and `tapes.ts` keep TMDB's answers, which tell what was watched here. */
export const ADVICE = 'advice';
export const DIRECTORS = 'directors';
export const OPENINGS = 'openings';
export const TAPES = 'tapes';
/** Where `cups.ts` keeps the games that are not finished. */
export const CUPS = 'cups';

/** A form opened before the cast was known, or a film recorded once more, takes it from the records. */
function withCast(e: Entry): Entry {
  const { tmdbId, cast } = e.movie;
  if (!tmdbId || cast) return e;
  const known = data.get().entries.find((o) => o.movie.tmdbId === tmdbId && o.movie.cast)?.movie.cast;
  return known ? { ...e, movie: { ...e.movie, cast: known } } : e;
}

/** Writes who acts in each film, by its TMDB number, to the records of that film. */
export const addCasts = (casts: Map<number, Actor[]>) =>
  repo.addCasts(data.get().entries.flatMap(({ id, movie }) => (casts.has(movie.tmdbId!) && !movie.cast ? [{ id, cast: casts.get(movie.tmdbId!)! }] : [])));

export async function saveEntry(entry: Entry, edits: PhotoEdits = {}) {
  const photos: PhotoWrites = {};
  for (const kind of ['ticket', 'cover'] as const) {
    const edit = edits[kind];
    if (edit !== undefined) photos[photoId(entry.id, kind)] = edit;
  }
  await repo.save([withCast(entry)], photos);
}

export const saveMany = (entries: Entry[], photos?: PhotoWrites) => repo.save(entries.map(withCast), photos);
export const removeEntry = (e: Entry) => repo.remove(e);
export const saveSettings = (s: Settings) => repo.saveSettings(s);
/** Keeps a film out of the ten best of its year, or lets it in again. */
export function leaveOut(film: number, out: boolean) {
  const { settings } = data.get();
  const others = (settings.leftOut ?? []).filter((id) => id !== film);
  saveSettings({ ...settings, leftOut: out ? [...others, film] : others }).catch(trouble);
}
/** Keeps my order of the best films of a year. */
export function rank(year: number, films: number[]) {
  const { settings } = data.get();
  saveSettings({ ...settings, ranking: { ...settings.ranking, [year]: films } }).catch(trouble);
}
export const saveMarks = (changes: Record<string, Mark | null>) => repo.saveMarks(changes);
export const readPhoto = (id: string) => repo.photo(id);

const urls = new Map<string, Promise<string | null>>();
/** An address for a stored photo. `version` changes when the photo is replaced. */
export function photoUrl(id: string, version: number): Promise<string | null> {
  const key = `${id}@${version}`;
  let url = urls.get(key);
  if (!url) {
    url = repo.photo(id).then((b) => b && URL.createObjectURL(b));
    url.catch(() => urls.delete(key));
    urls.set(key, url);
  }
  return url;
}

export function usePhoto(entry: Entry | undefined, kind: PhotoKind): string | null {
  const has = !!entry?.[kind];
  const id = entry?.id;
  const version = entry?.updatedAt ?? 0;
  const [got, setGot] = useState<{ key: string; url: string | null } | null>(null);
  const key = has ? `${id}-${kind}@${version}` : '';
  useEffect(() => {
    if (!has || !id) return;
    let live = true;
    photoUrl(photoId(id, kind), version).then((url) => live && setGot({ key, url })).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [has, id, kind, version, key]);
  return got?.key === key ? got.url : null;
}
