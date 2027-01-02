import { useEffect, useState } from 'react';
import { photoUrl } from '../data/store';
import { posterUrl } from '../lib/tmdb';
import { toneOf, type Tone } from '../lib/tone';
import { photoId, type Entry, type Movie } from '../lib/types';
import { titleHue } from '../ui/parts';

const loadImage = (src: string | null) =>
  new Promise<HTMLImageElement | null>((ok) => {
    if (!src) return ok(null);
    const i = new Image();
    // Without this the canvas may not be read or saved after a poster from another site is drawn on it.
    if (src.startsWith('https:')) i.crossOrigin = 'anonymous';
    i.onload = () => ok(i);
    i.onerror = () => ok(null);
    i.src = src;
  });

/**
 * The poster of a film, the photo that its record has instead first; null when there is none or it cannot be loaded.
 * `art` is another poster of the film that is to be used if it can.
 */
export async function posterImage({ movie, entry }: { movie: Movie; entry?: Entry }, size: 'w342' | 'w500' = 'w342', art?: string) {
  const own = entry?.cover ? await photoUrl(photoId(entry.id, 'cover'), entry.updatedAt).catch(() => null) : null;
  return (!own && art && (await loadImage(posterUrl(art, size)))) || loadImage(own ?? posterUrl(movie.poster, size));
}

const tones = new Map<string, Tone>();
const toneKey = (e: Entry) => (e.cover ? `${e.id}@${e.updatedAt}` : (e.movie.poster ?? e.movie.title));
/** The same colour as the card that stands in for a missing poster. */
const plain = (e: Entry): Tone => ({ h: titleHue(e.movie.title), c: 0.07 });

export async function readTone(entry: Entry): Promise<Tone> {
  const known = tones.get(toneKey(entry));
  if (known) return known;
  const img = await posterImage({ movie: entry.movie, entry });
  if (!img) return plain(entry);
  const c = new OffscreenCanvas(24, 36);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, 24, 36);
  const tone = toneOf(ctx.getImageData(0, 0, 24, 36).data);
  tones.set(toneKey(entry), tone);
  return tone;
}

/** The colours of these posters, filled in as the images arrive. */
export function useTones(entries: Entry[]): (e: Entry) => Tone {
  const [, redraw] = useState(0);
  useEffect(() => {
    let live = true;
    void (async () => {
      for (let i = 0; live && i < entries.length; i += 12) {
        await Promise.all(entries.slice(i, i + 12).map((e) => readTone(e).catch(() => null)));
        if (live) redraw((n) => n + 1);
      }
    })();
    return () => {
      live = false;
    };
  }, [entries]);
  return (e) => tones.get(toneKey(e)) ?? plain(e);
}
