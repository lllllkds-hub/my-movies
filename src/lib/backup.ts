import { isDate } from './dates';
import { photoId, type Actor, type Entry, type Mark, type Marks, type Movie } from './types';

interface BackupFile {
  app: 'my-movies';
  version: 1;
  savedAt: string;
  entries: Entry[];
  photos: Record<string, string>;
  /** Missing in files from before there were suggestions. */
  marks?: Marks;
}

const toDataUrl = (b: Blob) =>
  new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.onerror = () => no(r.error);
    r.readAsDataURL(b);
  });

const fromDataUrl = (s: string) => {
  const m = /^data:(image\/[\w.+-]+);base64,(.*)$/s.exec(s);
  if (!m) return null;
  return new Blob([Uint8Array.from(atob(m[2]!), (c) => c.charCodeAt(0))], { type: m[1]! });
};

export async function makeBackup(entries: Entry[], photo: (id: string) => Promise<Blob | null>, marks: Marks = {}): Promise<Blob> {
  const photos: BackupFile['photos'] = {};
  for (const e of entries) {
    for (const kind of ['ticket', 'cover'] as const) {
      const blob = e[kind] ? await photo(photoId(e.id, kind)) : null;
      if (blob) photos[photoId(e.id, kind)] = await toDataUrl(blob);
    }
  }
  const file: BackupFile = { app: 'my-movies', version: 1, savedAt: new Date().toISOString(), entries, photos, marks };
  return new Blob([JSON.stringify(file)], { type: 'application/json' });
}

const text = (v: unknown, max = 500) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

const isPath = (s: string) => /^\/[\w-]+\.\w+$/.test(s);

function cleanActor(v: unknown): Actor | null {
  const a = (v ?? {}) as Partial<Actor>;
  const [id, name, photo] = [num(a.id), text(a.name, 100), text(a.photo)];
  return id && name ? { id, name, ...(isPath(photo) && { photo }) } : null;
}

function cleanMovie(v: unknown): Movie | null {
  const m = (v ?? {}) as Partial<Movie>;
  const title = text(m.title, 300);
  const poster = text(m.poster);
  if (!title) return null;
  return {
    tmdbId: num(m.tmdbId) ?? null,
    title,
    ...(text(m.original) && { original: text(m.original, 300) }),
    ...(num(m.year) && { year: num(m.year)! }),
    ...(num(m.runtime) && { runtime: num(m.runtime)! }),
    ...(Array.isArray(m.genres) && { genres: m.genres.map((g) => text(g, 40)).filter(Boolean) }),
    ...(text(m.director) && { director: text(m.director, 300) }),
    ...(Array.isArray(m.cast) && { cast: m.cast.map(cleanActor).filter((a) => a !== null) }),
    ...(isPath(poster) && { poster }),
  };
}

const cleanStars = (v: unknown) => Math.max(0, Math.min(5, Math.round((num(v) ?? 0) * 2) / 2));

/** Rebuilds a record field by field, so a damaged or edited file cannot put odd data in the app. */
function cleanEntry(v: unknown): Entry | null {
  if (!v || typeof v !== 'object') return null;
  const e = v as Partial<Entry>;
  const movie = cleanMovie(e.movie);
  if (!text(e.id) || !isDate(text(e.date)) || !movie) return null;
  const now = Date.now();
  return {
    id: text(e.id),
    date: text(e.date),
    movie,
    rating: cleanStars(e.rating),
    review: text(e.review, 2000),
    place: text(e.place, 200),
    seat: text(e.seat, 200),
    ticket: e.ticket === true,
    cover: e.cover === true,
    ...(e.pick === true && { pick: true as const }),
    createdAt: num(e.createdAt) ?? now,
    updatedAt: num(e.updatedAt) ?? now,
  };
}

function cleanMark(v: unknown): Mark | null {
  const m = (v ?? {}) as Partial<Mark>;
  const movie = cleanMovie(m.movie);
  if (!movie?.tmdbId || (m.verdict !== 'seen' && m.verdict !== 'later' && m.verdict !== 'no')) return null;
  return { movie, verdict: m.verdict, rating: cleanStars(m.rating), vote: num(m.vote) ?? 0, votes: num(m.votes) ?? 0, updatedAt: num(m.updatedAt) ?? 0 };
}

export function readBackup(json: string): { entries: Entry[]; photos: Map<string, Blob>; marks: Marks; skipped: number } {
  let f: Partial<BackupFile>;
  try {
    f = JSON.parse(json) as Partial<BackupFile>;
  } catch {
    throw new Error('백업 파일이 아니거나 내용이 손상되었어요.');
  }
  if (f?.app !== 'my-movies' || !Array.isArray(f.entries)) throw new Error('이 앱에서 만든 백업 파일이 아니에요.');
  if ((f.version ?? 0) > 1) throw new Error('더 새로운 버전에서 만든 백업이에요. 앱을 새로 고친 뒤 다시 시도해 주세요.');
  const entries = f.entries.map(cleanEntry).filter((e) => e !== null);
  const photos = new Map<string, Blob>();
  for (const [id, data] of Object.entries(f.photos ?? {})) {
    const blob = typeof data === 'string' ? fromDataUrl(data) : null;
    if (blob) photos.set(id, blob);
  }
  for (const e of entries) {
    e.ticket &&= photos.has(photoId(e.id, 'ticket'));
    e.cover &&= photos.has(photoId(e.id, 'cover'));
  }
  const marks = Object.fromEntries(Object.values(f.marks ?? {}).flatMap((v) => cleanMark(v) ?? []).map((m) => [m.movie.tmdbId!, m]));
  return { entries, photos, marks, skipped: f.entries.length - entries.length };
}
