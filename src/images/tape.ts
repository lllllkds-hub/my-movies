import { arrange, inTwo, lettersOf, suits, swatches, type Look, type Swatch } from '../lib/tapes';
import { hex, oklab } from '../lib/tone';
import anton from './fonts/anton.woff2?url';
import archivo from './fonts/archivo.woff2?url';
import cinzel from './fonts/cinzel.woff2?url';
import courier from './fonts/courier.woff2?url';
import dmserif from './fonts/dmserif.woff2?url';
import josefin from './fonts/josefin.woff2?url';
import league from './fonts/league.woff2?url';
import michroma from './fonts/michroma.woff2?url';
import nothing from './fonts/nothing.woff2?url';
import rammetto from './fonts/rammetto.woff2?url';
import righteous from './fonts/righteous.woff2?url';

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** A film as a video tape. */
export interface TapeFilm {
  /** In English when it is known, as on the tapes of old. */
  title: string;
  genres: string[];
  img: HTMLImageElement | null;
  /** The colour of a tape without a poster. */
  hue: number;
}

/* ---------- Lettering ---------- */

interface Face {
  name: string;
  /** Height of the capitals, as a share of the size. */
  cap: number;
  weight?: number;
  caps?: true;
  /** Space between the letters, as a share of the size. */
  track?: number;
  /** A short title stands upright, one letter or one word below the other. */
  upright?: 'letters' | 'words';
  /** The genres that it goes with. */
  goes: string[];
}

const FACES: (Face & { url: string })[] = [
  { name: 'Michroma', url: michroma, cap: 0.75, caps: true, track: 0.02, goes: ['SF'] },
  { name: 'Cinzel', url: cinzel, cap: 0.7, caps: true, track: 0.06, goes: ['판타지', '모험', '역사', '전쟁'] },
  { name: 'Rammetto One', url: rammetto, cap: 0.78, caps: true, upright: 'letters', goes: ['애니메이션', '코미디', '가족'] },
  { name: 'Anton', url: anton, cap: 0.86, upright: 'words', goes: ['액션', '범죄', '서부', '코미디', '스릴러'] },
  { name: 'League Gothic', url: league, cap: 0.735, caps: true, track: 0.04, goes: ['공포', '스릴러', '전쟁', '액션'] },
  { name: 'Nothing You Could Do', url: nothing, cap: 0.787, goes: ['로맨스', '드라마'] },
  { name: 'Courier Prime', url: courier, cap: 0.58, track: -0.03, goes: ['미스터리', '다큐멘터리', '역사', '드라마'] },
  { name: 'Righteous', url: righteous, cap: 0.7, goes: ['음악', '애니메이션', '가족', '코미디'] },
  { name: 'DM Serif Display', url: dmserif, cap: 0.66, goes: ['드라마', '로맨스', '가족'] },
  { name: 'Archivo Black', url: archivo, cap: 0.69, track: -0.03, goes: ['코미디', '범죄', '다큐멘터리', '드라마'] },
  { name: 'Josefin Sans', url: josefin, cap: 0.74, caps: true, track: 0.12, goes: ['모험', 'SF', '드라마', '다큐멘터리'] },
];
/** For titles that are not in Latin letters. */
const KOREAN: Face = { name: 'Pretendard Variable', cap: 0.74, weight: 800, track: -0.02, upright: 'letters', goes: [] };

let loading: Promise<Face[]> | null = null;
/** The lettering that is there. Without any, every title is set in the letters of the app. */
const loadFaces = () =>
  (loading ??= Promise.all(
    FACES.map(async (face) => {
      try {
        document.fonts.add(await new FontFace(face.name, `url("${face.url}")`).load());
        return [face];
      } catch {
        loading = null;
        return [];
      }
    }),
  ).then((all) => all.flat()));

interface Setting {
  face: Face;
  /** What stands below or beside each other. */
  parts: string[];
  way: 'letters' | 'words' | 'along';
  size: number;
  /** How much the letters are stretched upwards. */
  pull: number;
}

const track = (f: Face) => f.track ?? 0;
function use(ctx: Ctx, f: Face, size: number) {
  ctx.font = `${f.weight ?? 400} ${size}px "${f.name}"`;
  ctx.letterSpacing = `${track(f) * size}px`;
}
/** The width of a text at size 1. */
function wide(ctx: Ctx, f: Face, text: string) {
  use(ctx, f, 100);
  return ctx.measureText(text).width / 100 - track(f);
}

/** From one letter to the one below it, by the height of the capitals. */
const LEADING = 1.1;

/** The largest way to set a title on a spine, `w` wide, with `room` for it along the tape. */
function setTitle(ctx: Ctx, title: string, face: Face, w: number, room: number): Setting {
  const text = face.caps ? title.toUpperCase() : title;
  const words = text.split(/\s+/);
  const letters = [...text.replace(/\s+/g, '')];
  const long = (parts: string[]) => Math.max(...parts.map((p) => wide(ctx, face, p)));
  if (face.upright === 'letters' && letters.length <= 7 && (face === KOREAN || words.length === 1)) {
    const size = Math.min((w * 0.72) / long(letters), (room * 0.98) / ((letters.length + (words.length - 1) * 0.4) * face.cap * LEADING), w * 0.98);
    return { face, parts: words.flatMap((s, i) => (i ? [' ', ...s] : [...s])), way: 'letters', size, pull: 1 };
  }
  if (face.upright === 'words' && words.length > 2 && words.length < 5 && words.every((s) => s.length < 8)) {
    const size = (w * 0.84) / long(words);
    return { face, parts: words, way: 'words', size, pull: Math.min(1.9, room / (words.length * size * face.cap * 1.12)) };
  }
  const size = (parts: string[], cap: number) => Math.min((w * cap) / face.cap, (room * 0.98) / long(parts));
  // The shorter a title, the larger its letters.
  const one = size([text], 0.4 + Math.max(0, 9 - text.length) * 0.022);
  const parts = words.length > 1 ? inTwo(text, (s) => wide(ctx, face, s)) : [text];
  const two = size(parts, 0.27);
  return parts.length > 1 && one * face.cap < w * 0.24 && two > one * 1.08
    ? { face, parts, way: 'along', size: two, pull: 1 }
    : { face, parts: [text], way: 'along', size: one, pull: 1 };
}

/** Lettering for every title that goes with its genres and its length, and a different one for each. */
function chooseFaces(ctx: Ctx, films: TapeFilm[], faces: Face[], w: number, room: number[]): Setting[] {
  const all = films.flatMap((film, i) => {
    const latin = lettersOf(film.title);
    if (!latin || !faces.length) return [{ i, set: setTitle(ctx, latin ?? film.title, KOREAN, w, room[i]!), fit: 9 }];
    return faces.map((face) => {
      const set = setTitle(ctx, latin, face, w, room[i]!);
      const genre = Math.max(0, ...film.genres.map((g, k) => (face.goes.includes(g) ? 1 - k * 0.15 - face.goes.indexOf(g) * 0.1 : 0)));
      // Titles that stand upright are rare, so they come first.
      return { i, set, fit: genre + Math.min(1, (set.size * face.cap * set.pull) / (w * 0.3)) + (set.way === 'along' ? 0 : 0.3) };
    });
  });
  all.sort((a, b) => b.fit - a.fit);
  const chosen: Setting[] = [];
  const taken = new Set<Face>();
  for (const again of [false, true])
    for (const { i, set } of all) {
      if (chosen[i] || (!again && set.face !== KOREAN && taken.has(set.face))) continue;
      chosen[i] = set;
      taken.add(set.face);
    }
  return chosen;
}

function writeTitle(ctx: Ctx, { face, parts, way, size, pull }: Setting, ink: string, w: number, from: number, room: number) {
  ctx.save();
  ctx.fillStyle = ink;
  ctx.textAlign = 'left';
  const cap = size * face.cap;
  const half = (text: string) => (wide(ctx, face, text) * size) / 2;
  const put = (text: string, x: number, y: number) => {
    const left = x - half(text);
    use(ctx, face, size);
    ctx.fillText(text, left, y);
  };
  if (way === 'along') {
    ctx.translate(w / 2, from + room / 2);
    ctx.rotate(Math.PI / 2);
    parts.forEach((text, i) => put(text, 0, cap / 2 + (i - (parts.length - 1) / 2) * size * (face.cap + 0.34)));
  } else {
    const step = (text: string) => (text === ' ' ? 0.4 : 1) * cap * pull * (way === 'words' ? 1.12 : LEADING);
    let y = from + (room - parts.reduce((sum, p) => sum + step(p), 0)) / 2;
    for (const text of parts) {
      y += step(text);
      ctx.save();
      ctx.translate(w / 2, y - cap * pull * 0.06);
      ctx.scale(1, pull);
      if (text !== ' ') put(text, 0, 0);
      ctx.restore();
    }
  }
  ctx.restore();
}

/* ---------- The poster ---------- */

const small = (w: number, h: number) => {
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  return { c, ctx };
};

/** The grid on which the best part of a poster is looked for. */
const COLS = 60;
const ROWS = 90;

/** How much there is to see in each part of a poster: sums of all that lies above and to the left. */
function sights(img: CanvasImageSource): Float64Array {
  const { ctx } = small(COLS, ROWS);
  ctx.drawImage(img, 0, 0, COLS, ROWS);
  const px = ctx.getImageData(0, 0, COLS, ROWS).data;
  const lab = Array.from({ length: COLS * ROWS }, (_, i) => oklab(px[i * 4]!, px[i * 4 + 1]!, px[i * 4 + 2]!));
  const sum = new Float64Array((COLS + 1) * (ROWS + 1));
  for (let y = 0; y < ROWS; y++) {
    let row = 0;
    for (let x = 0; x < COLS; x++) {
      const [l, a, b] = lab[y * COLS + x]!;
      let near = 0;
      let n = 0;
      for (let v = Math.max(0, y - 3); v <= Math.min(ROWS - 1, y + 3); v++)
        for (let u = Math.max(0, x - 3); u <= Math.min(COLS - 1, x + 3); u++, n++) near += lab[v * COLS + u]![0];
      const c = Math.hypot(a, b);
      const h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
      // Faces draw the eye first.
      const skin = l > 0.35 && l < 0.93 && c > 0.025 && c < 0.15 ? Math.max(0, 1 - Math.abs(h - 55) / 40) : 0;
      // The title and the names stand at the edges and at the foot.
      const t = y / ROWS;
      const down = t < 0.16 ? t / 0.16 : t < 0.6 ? 1 : Math.max(0.1, 1 - (t - 0.6) * 3.2);
      const across = 1 - Math.abs((2 * x) / COLS - 1) * 0.5;
      row += (Math.abs(l - near / n) * 3 + skin * 0.35 + c * 0.5) * down * across;
      sum[(y + 1) * (COLS + 1) + x + 1] = sum[y * (COLS + 1) + x + 1]! + row;
    }
  }
  return sum;
}

interface Art {
  img: HTMLImageElement;
  sights: Float64Array;
}
type Part = [x: number, y: number, w: number, h: number];

/** The part of a poster where most can be seen: `tall` times as high as wide, and up to `share` of the poster's width. */
function bestPart({ img, sights: sum }: Art, tall: number, share: number): Part {
  const shape = img.height / img.width;
  const z = Math.min(share, shape / tall);
  const w = Math.max(1, Math.round(z * COLS));
  const h = Math.min(ROWS, Math.max(1, Math.round(((z * tall) / shape) * ROWS)));
  const at = (x: number, y: number) => sum[y * (COLS + 1) + x]!;
  let most = -1;
  let best = [0, 0] as [number, number];
  for (let y = 0; y + h <= ROWS; y++)
    for (let x = 0; x + w <= COLS; x++) {
      const s = at(x + w, y + h) - at(x + w, y) - at(x, y + h) + at(x, y);
      if (s > most) [most, best] = [s, [x, y]];
    }
  const width = z * img.width;
  const height = width * tall;
  return [Math.min(img.width - width, (best[0] / COLS) * img.width), Math.max(0, Math.min(img.height - height, (best[1] / ROWS) * img.height)), width, height];
}

/** A part of the poster that fades out towards its lower edge. */
function fading(art: Art, part: Part, w: number, h: number) {
  const k = 2;
  const { c, ctx } = small(Math.ceil(w * k), Math.ceil(h * k));
  ctx.drawImage(art.img, ...part, 0, 0, c.width, c.height);
  ctx.globalCompositeOperation = 'destination-in';
  const out = ctx.createLinearGradient(0, c.height * 0.6, 0, c.height);
  for (let t = 0; t <= 1; t += 0.125) out.addColorStop(t, `rgba(0,0,0,${1 - t * t * (3 - 2 * t)})`);
  ctx.fillStyle = out;
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

/** The colours of a poster from `top` down, without its shapes, and how light they are. */
function haze(img: HTMLImageElement, top: number) {
  const mid = small(24, 64);
  const tiny = small(6, 16);
  mid.ctx.drawImage(img, 0, top, img.width, img.height - top, 0, 0, 24, 64);
  tiny.ctx.drawImage(mid.c, 0, 0, 6, 16);
  mid.ctx.drawImage(tiny.c, 0, 0, 24, 64);
  const px = tiny.ctx.getImageData(0, 0, 6, 16).data;
  const light = Array.from({ length: 6 * 16 }, (_, i) => oklab(px[i * 4]!, px[i * 4 + 1]!, px[i * 4 + 2]!)[0]);
  return { c: mid.c, l: light.reduce((a, b) => a + b, 0) / light.length };
}

/* ---------- The tape ---------- */

interface Colour {
  l: number;
  c: number;
  h: number;
}
const css = ({ l, c, h }: Colour) => hex(l, c, h);
const between = (low: number, v: number, high: number) => Math.min(high, Math.max(low, v));

/** Room for the title on each kind of tape: from where to where, for a tape `w` wide and `h` tall. */
function space(look: Look, hasArt: boolean, w: number, h: number): [from: number, to: number] {
  const top = w * 0.3;
  const foot = h - w * 0.64;
  if (!hasArt) return [top, foot];
  if (look === 'foot') return [top, foot - w * 1.16];
  return [{ art: w * 1.86, fade: w * 1.86, block: w * 1.5, round: w * 1.38 }[look], foot];
}

/** Yellow only looks like itself when it is light. */
const isYellow = (h: number) => h > 62 && h < 118;

/** Colours the spine, puts the poster on it, and returns the colour on which the title stands. */
function paint(ctx: Ctx, look: Look, art: Art | null, colours: Swatch[], w: number, h: number): Colour {
  const fill = (colour: Colour) => {
    ctx.fillStyle = css(colour);
    ctx.fillRect(0, 0, w, h);
    return colour;
  };
  const top = (weight: (s: Swatch) => number) => colours.reduce((a, b) => (weight(b) > weight(a) ? b : a));
  /** The colour that stands out, even when little of the poster has it. */
  const strong = top((s) => s.c * s.share ** 0.35);
  if (!art) return fill({ l: 0.42, c: 0.075, h: strong.h });

  if (look === 'art' || look === 'fade') {
    const part = bestPart(art, 2, 0.64);
    let ground: Colour;
    if (look === 'art') {
      const { c, l } = haze(art.img, Math.min(part[1] + part[3] * 0.7, art.img.height * 0.6));
      const light = l > 0.7;
      const from = h * 0.15;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(c, -w * 0.5, from, w * 2, h - from);
      // The title has to stand out from it.
      ctx.fillStyle = light ? 'rgba(255,255,255,.34)' : `rgba(0,0,0,${between(0.2, 0.2 + (l - 0.4) * 1.4, 0.55)})`;
      ctx.fillRect(0, from, w, h - from);
      ground = { l: light ? 0.86 : 0.4, c: 0.05, h: strong.h };
    } else {
      const main = top((s) => (s.c + 0.03) * Math.sqrt(s.share) * (1 - Math.abs(s.l - 0.58) * 1.5));
      ground = fill({ l: main.l > 0.7 ? between(0.78, main.l, 0.86) : between(0.36, main.l, 0.58), c: Math.min(main.c, main.l > 0.7 ? 0.06 : 0.13), h: main.h });
    }
    ctx.drawImage(fading(art, part, w, w * 2), 0, 0, w, w * 2);
    return ground;
  }
  if (look === 'block') {
    const ground = fill(
      strong.c > 0.06
        ? { l: isYellow(strong.h) ? 0.83 : between(0.42, strong.l, 0.6), c: between(0.09, strong.c * 1.1, 0.17), h: strong.h }
        : { l: 0.3, c: Math.min(0.03, strong.c), h: strong.h },
    );
    ctx.drawImage(art.img, ...bestPart(art, 1.34, 0.8), 0, 0, w, w * 1.34);
    return ground;
  }
  if (look === 'foot') {
    const cool = strong.h > 125 && strong.h < 290;
    const ground = fill(cool ? { l: 0.89, c: 0.018, h: strong.h } : { l: 0.9, c: 0.034, h: 78 });
    ctx.drawImage(art.img, ...bestPart(art, 1.2, 0.85), 0, h - w * 1.2, w, w * 1.2);
    return ground;
  }
  const ground = fill({ l: isYellow(strong.h) ? 0.83 : between(0.54, strong.l, 0.63), c: between(0.1, strong.c * 1.1, 0.17), h: strong.h });
  const d = w * 0.86;
  ctx.save();
  ctx.beginPath();
  ctx.arc(w / 2, w * 0.28 + d / 2, d / 2, 0, 7);
  ctx.clip();
  ctx.drawImage(art.img, ...bestPart(art, 1, 0.7), (w - d) / 2, w * 0.28, d, d);
  ctx.restore();
  return ground;
}

/** A colour for the words that can be read on `ground`: one of the poster's own if it may stand out, or nearly white or black. */
function inkOn(ground: Colour, colours: Swatch[], look: Look): string {
  const dark = ground.l < 0.69;
  const turn = (h: number) => Math.abs(((h - ground.h + 540) % 360) - 180);
  const own = colours.filter((s) => s.c > 0.1 && s.share > 0.02 && (look === 'art' || turn(s.h) > 50)).sort((a, b) => b.c - a.c)[0];
  if (own && (look === 'round' ? !dark : look === 'art' && dark)) {
    return hex(dark ? Math.max(0.84, own.l) : Math.min(0.44, own.l), dark ? Math.min(0.12, own.c) : Math.min(0.19, own.c * 1.1), own.h);
  }
  return dark ? hex(0.965, 0.018, 85) : hex(0.27, 0.05, look === 'foot' ? (own ?? colours[0]!).h : ground.h);
}

/** The mark of the cassette: three letters in a thin frame. */
function mark(ctx: Ctx, ink: string, w: number, y: number) {
  const width = w * 0.47;
  const height = w * 0.215;
  ctx.strokeStyle = ink;
  ctx.lineWidth = w * 0.015;
  ctx.strokeRect((w - width) / 2, y, width, height);
  ctx.fillStyle = ink;
  ctx.font = `800 ${w * 0.172}px "Pretendard Variable"`;
  ctx.letterSpacing = `${w * 0.004}px`;
  ctx.textAlign = 'center';
  ctx.fillText('VHS', w / 2, y + height / 2 + w * 0.0615);
  ctx.textAlign = 'left';
}

/** Numbers that look random and are the same every time. */
const dice = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Light on the curved sides, and the paper that shows where the sleeve is worn. */
function age(ctx: Ctx, w: number, h: number, roll: () => number) {
  const side = ctx.createLinearGradient(0, 0, w, 0);
  for (const [at, colour] of [[0, '0,0,0,.2'], [0.06, '0,0,0,.05'], [0.13, '255,255,255,.09'], [0.24, '255,255,255,0'], [0.86, '0,0,0,0'], [1, '0,0,0,.2']] as const) side.addColorStop(at, `rgba(${colour})`);
  ctx.fillStyle = side;
  ctx.fillRect(0, 0, w, h);

  const u = w / 90;
  const paper = (alpha: number) => `rgba(236,220,190,${alpha})`;
  // A broken line along the edge.
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, w * 0.05);
  ctx.setLineDash(Array.from({ length: 24 }, (_, i) => (i % 2 ? 4 + roll() * 34 : 10 + roll() ** 2 * 120) * u));
  ctx.lineWidth = 2.2 * u;
  ctx.strokeStyle = paper(0.72);
  ctx.stroke();
  ctx.setLineDash([]);
  // Rubbed corners.
  for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]] as const)
    for (let i = 0; i < 12; i++) {
      const far = roll() ** 1.6 * 9 * u;
      const turn = (roll() * Math.PI) / 2;
      ctx.fillStyle = paper(0.35 + roll() * 0.5);
      ctx.beginPath();
      ctx.ellipse(x + (x ? -1 : 1) * Math.cos(turn) * far, y + (y ? -1 : 1) * Math.sin(turn) * far, (0.5 + roll() * 1.5) * u, (0.4 + roll()) * u, roll() * 3, 0, 7);
      ctx.fill();
    }
  // Fine scratches.
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const x = roll() * w;
    const y = roll() * h;
    ctx.strokeStyle = `rgba(255,250,240,${0.08 + roll() * 0.14})`;
    ctx.lineWidth = (0.5 + roll() * 0.5) * u;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + (roll() - 0.5) * 14 * u, y + 10 * u, x + (roll() - 0.5) * 18 * u, y + (14 + roll() * 30) * u);
    ctx.stroke();
  }
}

/** Draws the spines of these films beside each other, each one `w` wide and `h` tall. */
export async function drawTapes(ctx: CanvasRenderingContext2D, films: TapeFilm[], x: number, y: number, w: number, h: number, gap: number) {
  const faces = await loadFaces();
  const seen = films.map(({ img, hue }) => {
    if (!img) return { art: null, colours: [{ l: 0.4, c: 0.07, h: hue, share: 1 }] };
    const { ctx: tiny } = small(24, 36);
    tiny.drawImage(img, 0, 0, 24, 36);
    return { art: { img, sights: sights(img) }, colours: swatches(tiny.getImageData(0, 0, 24, 36).data) };
  });
  const looks = arrange(seen.map((s) => suits(s.colours)));
  const spaces = looks.map((look, i) => space(look, !!seen[i]!.art, w, h));
  const titles = chooseFaces(ctx, films, faces, w, spaces.map(([from, to]) => to - from));
  films.forEach((film, i) => {
    const look = looks[i]!;
    const { art, colours } = seen[i]!;
    const [from, to] = spaces[i]!;
    ctx.save();
    ctx.translate(x + i * (w + gap), y);
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, w * 0.05);
    ctx.clip();
    const ground = paint(ctx, look, art, colours, w, h);
    const ink = inkOn(ground, colours, look);
    writeTitle(ctx, titles[i]!, ink, w, from, to - from);
    mark(ctx, ink, w, to + w * 0.19);
    age(ctx, w, h, dice(film.hue * 977 + i));
    ctx.restore();
  });
}
