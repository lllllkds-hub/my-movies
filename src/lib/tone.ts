/** The colour of a poster as hue (degrees) and strength (OKLCH chroma), without its lightness. */
export interface Tone {
  h: number;
  c: number;
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** sRGB (0 to 255) to OKLab. */
export function oklab(r8: number, g8: number, b8: number): [l: number, a: number, b: number] {
  const [r, g, b] = [r8, g8, b8].map((v) => toLinear(v / 255)) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function rgb(L: number, c: number, h: number): number[] {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** A "#rrggbb" colour. Where the screen cannot show the strength asked for, it gets the nearest it can. */
export function hex(l: number, c: number, h: number): string {
  let k = c;
  let out = rgb(l, k, h);
  while (k > 0.002 && out.some((v) => v < -0.0005 || v > 1.0005)) out = rgb(l, (k -= 0.004), h);
  return `#${out.map((v) => Math.round(toGamma(Math.min(1, Math.max(0, v))) * 255).toString(16).padStart(2, '0')).join('')}`;
}

const BINS = 24;

/** The colour that stands out in an image (RGBA bytes): the strongest group of hues, whatever covers most of it. */
export function toneOf(px: ArrayLike<number>): Tone {
  const sum = Array.from({ length: BINS }, () => ({ w: 0, a: 0, b: 0, c: 0 }));
  let n = 0;
  for (let i = 0; i < px.length; i += 4) {
    const [l, a, b] = oklab(px[i]!, px[i + 1]!, px[i + 2]!);
    n++;
    const c = Math.hypot(a, b);
    // Nearly black and nearly white areas have a hue, but nobody sees it.
    if (l < 0.18 || l > 0.96 || c < 0.03) continue;
    const bin = sum[Math.floor((((Math.atan2(b, a) / (2 * Math.PI) + 1) % 1) * BINS) % BINS)]!;
    const w = c * c;
    bin.w += w;
    bin.a += a * w;
    bin.b += b * w;
    bin.c += c * w;
  }
  const near = (i: number) => [sum[(i + BINS - 1) % BINS]!, sum[i]!, sum[(i + 1) % BINS]!];
  const weight = (i: number) => near(i).reduce((s, b) => s + b.w, 0);
  const best = sum.reduce((a, _, i) => (weight(i) > weight(a) ? i : a), 0);
  const w = weight(best);
  // A few coloured pixels do not give a black-and-white poster a colour.
  if (!n || w / n < 0.00012) return { h: 0, c: 0 };
  const [a, b, c] = near(best).reduce(([x, y, z], g) => [x + g.a, y + g.b, z + g.c], [0, 0, 0]) as [number, number, number];
  return { h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360, c: c / w };
}

/** A ground for white text in the poster's own colour. */
export const deep = ({ h, c }: Tone) => (c ? hex(0.44, Math.min(0.15, Math.max(0.07, c)), h) : hex(0.3, 0, 0));
/** The same, but yellow, which only turns brown when it is dark, stays bright under black text. */
export function ground({ h, c }: Tone): { colour: string; dark: boolean } {
  if (h > 62 && h < 125 && c > 0.07) return { colour: hex(0.84, Math.min(0.16, c * 1.05), h), dark: false };
  return { colour: deep({ h, c }), dark: true };
}
/** A bright line on black. */
export const bright = (t: Tone) => hex(0.76, t.c && Math.min(0.17, Math.max(0.1, t.c * 1.15)), t.h);
