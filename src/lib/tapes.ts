import { oklab } from './tone';

/** One of the main colours of an image in OKLCH, and how much of the image it covers (0 to 1). */
export interface Swatch {
  l: number;
  c: number;
  h: number;
  share: number;
}

type Lab = [l: number, a: number, b: number];
/** A difference in colour counts more than one in lightness. */
const apart = (p: Lab, q: Lab) => (p[0] - q[0]) ** 2 + 2 * (p[1] - q[1]) ** 2 + 2 * (p[2] - q[2]) ** 2;
const mean = (all: Lab[]) => [0, 1, 2].map((k) => all.reduce((sum, p) => sum + p[k]!, 0) / all.length) as Lab;

/** The main colours of an image (RGBA bytes), the most common first. */
export function swatches(px: ArrayLike<number>, most = 7): Swatch[] {
  const all: Lab[] = [];
  for (let i = 0; i < px.length; i += 4) all.push(oklab(px[i]!, px[i + 1]!, px[i + 2]!));
  // Starts with the average and the colours that lie farthest from those already taken, so small bright areas count too.
  const seeds = [mean(all)];
  while (seeds.length < most) {
    const far = all.map((p) => Math.min(...seeds.map((s) => apart(p, s))));
    const farthest = Math.max(...far);
    if (farthest < 0.0004) break;
    seeds.push(all[far.indexOf(farthest)]!);
  }
  let groups: Lab[][] = [];
  for (let round = 0; round < 8; round++) {
    groups = seeds.map(() => []);
    for (const p of all) {
      const d = seeds.map((s) => apart(p, s));
      groups[d.indexOf(Math.min(...d))]!.push(p);
    }
    groups.forEach((g, i) => g.length && (seeds[i] = mean(g)));
  }
  return groups
    .flatMap((g, i) => {
      const [l, a, b] = seeds[i]!;
      return g.length ? [{ l, c: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360, share: g.length / all.length }] : [];
    })
    .sort((a, b) => b.share - a.share);
}

/**
 * How the spine of a tape is laid out: the poster runs into its own blurred colours ('art') or into one plain colour ('fade'),
 * it stands above a plain ground ('block') or at the foot of a pale one ('foot'), or it is a round picture on a strong colour ('round').
 */
export const LOOKS = ['art', 'fade', 'block', 'foot', 'round'] as const;
export type Look = (typeof LOOKS)[number];

/** How many of ten tapes have each look. */
const SHARE: Record<Look, number> = { art: 3, fade: 2, block: 2, foot: 2, round: 1 };

/** How well each look suits a film with these colours. */
export function suits(colours: Swatch[]): Record<Look, number> {
  const light = colours.reduce((sum, s) => sum + s.l * s.share, 0);
  const colourful = colours.reduce((sum, s) => sum + s.c * s.share, 0);
  const vivid = Math.max(...colours.map((s) => s.c * Math.min(1, s.share * 5)));
  return {
    art: Math.min(1, colourful / 0.09),
    fade: 0.55,
    block: 0.5 + Math.min(0.3, vivid * 1.5),
    foot: 0.25 + light * 0.7,
    round: Math.min(1.5, vivid / 0.11),
  };
}

/** Gives every tape a look that suits it, as many of each as in `SHARE`, and never the same one to two neighbours. */
export function arrange(films: Record<Look, number>[]): Look[] {
  const left = Object.fromEntries(LOOKS.map((look) => [look, Math.ceil((SHARE[look] * films.length) / 10)])) as Record<Look, number>;
  let best: Look[] = [];
  let most = -Infinity;
  const now: Look[] = [];
  const go = (sum: number) => {
    const i = now.length;
    if (i === films.length) {
      if (sum > most) [best, most] = [[...now], sum];
      return;
    }
    for (const look of LOOKS) {
      if (!left[look] || now[i - 1] === look) continue;
      left[look]--;
      now.push(look);
      go(sum + films[i]![look]);
      now.pop();
      left[look]++;
    }
  };
  go(0);
  return best;
}

/** A title in Latin letters that the lettering has, or null. Rare accents are left out: "Sirāt" becomes "Sirat". */
export function lettersOf(title: string): string | null {
  const plain = title
    .normalize('NFC')
    .replace(/[\u0100-\u024f]/g, (c) => c.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
    .trim();
  return /^[\u0020-\u007e\u00a1-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2026]+$/.test(plain) && /[a-z\d]/i.test(plain) ? plain : null;
}

/** Breaks a title into two lines of about the same length, after a colon when there is one near the middle. */
export function inTwo(title: string, wide: (text: string) => number): string[] {
  const words = title.split(/\s+/);
  let best = [title];
  let least = Infinity;
  for (let i = 1; i < words.length; i++) {
    const two = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    const long = Math.max(...two.map(wide)) * (/[:–—-]$/.test(two[0]!) ? 0.7 : 1);
    if (long < least) [best, least] = [two, long];
  }
  return best;
}
