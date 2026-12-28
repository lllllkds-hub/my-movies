import { APP_NAME } from '../config';
import { photoUrl } from '../data/store';
import { monthNo, WEEKDAYS } from '../lib/dates';
import { fitGrid } from '../lib/grid';
import { counts, hours, inMonth, inYear, peaks, score, summarize } from '../lib/stats';
import { posterUrl } from '../lib/tmdb';
import { photoId, type Entry } from '../lib/types';
import { titleHue } from '../ui/parts';

const W = 1080;
const H = 1350;
const PAD = 84;
const INK = '#000000';
const SOFT = '#6c6c70';
const LINE = '#e5e5ea';
const STAR = '#ff9500';
const RED = '#e9152d';
const STAR_PATH =
  'M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z';

type Ctx = CanvasRenderingContext2D;
type Pic = { entry: Entry; img: HTMLImageElement | null };

const font = (size: number, weight = 400) => `${weight} ${size}px "Pretendard Variable", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;

const loadImage = (src: string | null) =>
  new Promise<HTMLImageElement | null>((ok) => {
    if (!src) return ok(null);
    const i = new Image();
    // Without this the canvas may not be saved after a poster from another site is drawn on it.
    if (src.startsWith('https:')) i.crossOrigin = 'anonymous';
    i.onload = () => ok(i);
    i.onerror = () => ok(null);
    i.src = src;
  });

const loadPics = (entries: Entry[], big = false): Promise<Pic[]> =>
  Promise.all(
    entries.map(async (entry) => {
      const own = entry.cover ? await photoUrl(photoId(entry.id, 'cover'), entry.updatedAt).catch(() => null) : null;
      return { entry, img: await loadImage(own ?? posterUrl(entry.movie.poster, big ? 'w500' : 'w342')) };
    }),
  );

function say(ctx: Ctx, text: string, x: number, y: number, size: number, weight = 400, colour = INK, align: CanvasTextAlign = 'left') {
  ctx.font = font(size, weight);
  ctx.fillStyle = colour;
  ctx.textAlign = align;
  ctx.letterSpacing = `${-0.02 * size}px`;
  ctx.fillText(text, x, y);
}

const width = (ctx: Ctx, text: string, size: number, weight = 400) => {
  ctx.font = font(size, weight);
  ctx.letterSpacing = `${-0.02 * size}px`;
  return ctx.measureText(text).width;
};

/** Breaks text into lines that fit; the last one ends in "…" when there is more. */
function wrap(ctx: Ctx, text: string, max: number, lines: number, size: number, weight = 400): string[] {
  const out: string[] = [];
  let line = '';
  const words = text.trim().split(/(\s+)/);
  const put = (s: string) => {
    if (width(ctx, line + s, size, weight) <= max) {
      line += s;
      return;
    }
    if (line.trim()) out.push(line.trim());
    line = '';
    for (const c of s.trimStart()) {
      if (width(ctx, line + c, size, weight) > max) {
        out.push(line);
        line = '';
      }
      line += c;
    }
  };
  words.forEach(put);
  if (line.trim()) out.push(line.trim());
  if (out.length <= lines) return out;
  let last = out[lines - 1]!;
  while (last && width(ctx, `${last}…`, size, weight) > max) last = last.slice(0, -1);
  return [...out.slice(0, lines - 1), `${last.trimEnd()}…`];
}

function poster(ctx: Ctx, { entry, img }: Pic, x: number, y: number, w: number) {
  const h = w * 1.5;
  const r = Math.min(18, w * 0.06);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.clip();
  if (img) {
    const k = Math.max(w / img.width, h / img.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, x + (w - img.width * k) / 2, y + (h - img.height * k) / 2, img.width * k, img.height * k);
  } else {
    ctx.fillStyle = `hsl(${titleHue(entry.movie.title)} 22% 38%)`;
    ctx.fillRect(x, y, w, h);
    const size = w * 0.13;
    wrap(ctx, entry.movie.title, w * 0.8, 4, size, 600).forEach((l, i) => say(ctx, l, x + w * 0.1, y + w * 0.24 + i * size * 1.3, size, 600, '#fff'));
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,.08)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.stroke();
}

function wall(ctx: Ctx, pics: Pic[], x: number, y: number, w: number, h: number) {
  const gap = pics.length > 30 ? 10 : pics.length > 12 ? 14 : 22;
  const { cols, rows, cell } = fitGrid(pics.length, w, h, gap, 430);
  const top = y + (h - rows * cell * 1.5 - (rows - 1) * gap) / 2;
  pics.forEach((p, i) => {
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, pics.length - row * cols);
    const left = x + (w - inRow * cell - (inRow - 1) * gap) / 2;
    poster(ctx, p, left + (i % cols) * (cell + gap), top + row * (cell * 1.5 + gap), cell);
  });
}

function stars(ctx: Ctx, value: number, x: number, y: number, size: number) {
  const path = new Path2D(STAR_PATH);
  for (let i = 0; i < 5; i++) {
    ctx.save();
    ctx.translate(x + i * size * 1.06, y);
    ctx.scale(size / 24, size / 24);
    ctx.fillStyle = LINE;
    ctx.fill(path);
    ctx.beginPath();
    ctx.rect(0, 0, 24 * Math.max(0, Math.min(1, value - i)), 24);
    ctx.clip();
    ctx.fillStyle = STAR;
    ctx.fill(path);
    ctx.restore();
  }
}

async function sheet() {
  await Promise.all([400, 600, 700, 800].map((w) => document.fonts.load(font(40, w), `${APP_NAME} 2026`)));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';
  return { c, ctx };
}

/** A number with a small unit after it; returns where the next one can start. */
function figure(ctx: Ctx, value: string, unit: string, x: number, y: number, size = 60) {
  say(ctx, value, x, y, size, 700);
  const w = width(ctx, value, size, 700);
  say(ctx, unit, x + w + 6, y, size * 0.56, 600, SOFT);
  return x + w + 6 + width(ctx, unit, size * 0.56, 600) + 44;
}

/** The month-end picture: number of films, time, all posters and the best film. */
export async function drawMonth(all: Entry[], ym: string): Promise<HTMLCanvasElement> {
  const entries = inMonth(all, ym);
  const sum = summarize(entries);
  const [{ c, ctx }, pics] = await Promise.all([sheet(), loadPics(entries, entries.length <= 4)]);

  say(ctx, `${ym.slice(0, 4)}년`, PAD, 142, 40, 600, SOFT);
  say(ctx, `${monthNo(ym)}월`, PAD - 4, 262, 124, 800);
  let x = figure(ctx, String(sum.count), '편', PAD, 366);
  if (sum.minutes) {
    const h = Math.floor(sum.minutes / 60);
    if (h) x = figure(ctx, String(h), '시간', x, 366) - 30;
    if (sum.minutes % 60) figure(ctx, String(sum.minutes % 60), '분', x, 366);
  }

  const best = sum.best[0];
  const foot = best ? 1090 : 1220;
  wall(ctx, pics, PAD, 430, W - PAD * 2, foot - 430 - 48);

  if (best) {
    ctx.fillStyle = LINE;
    ctx.fillRect(PAD, foot, W - PAD * 2, 2);
    say(ctx, '이달의 영화', PAD, foot + 58, 30, 600, RED);
    const room = W - PAD * 2 - 230;
    say(ctx, wrap(ctx, best.movie.title, room, 1, 46, 700)[0] ?? '', PAD, foot + 116, 46, 700);
    stars(ctx, best.rating, W - PAD - 214, foot + 80, 40);
    if (best.review) say(ctx, wrap(ctx, best.review, W - PAD * 2, 1, 34)[0] ?? '', PAD, foot + 172, 34, 400, SOFT);
  }
  say(ctx, APP_NAME, W - PAD, 142, 34, 600, SOFT, 'right');
  return c;
}

/** The year-end picture: every poster of the year over the numbers. */
export async function drawYear(all: Entry[], year: number): Promise<HTMLCanvasElement> {
  const entries = inYear(all, year);
  const sum = summarize(entries);
  const { months, weekdays } = counts(entries);
  const [{ c, ctx }, pics] = await Promise.all([sheet(), loadPics(entries.slice(-120))]);

  say(ctx, '올해 본 영화', PAD, 142, 40, 600, SOFT);
  say(ctx, `${year}`, PAD - 6, 262, 124, 800);
  say(ctx, APP_NAME, W - PAD, 142, 34, 600, SOFT, 'right');

  const top = peaks(months);
  const day = peaks(weekdays);
  const best = sum.best[0];
  const rows: [string, string][] = [
    ['본 영화', `${sum.count}편`],
    ...(sum.minutes ? ([['함께한 시간', hours(sum.minutes)]] as [string, string][]) : []),
    ['가장 많이 본 달', `${top.map((m) => `${m + 1}월`).slice(0, 3).join('·')} ${months[top[0]!]}편`],
    ...(day.length < 4 ? ([['가장 많이 본 요일', `${day.map((d) => WEEKDAYS[d]).join('·')}요일`]] as [string, string][]) : []),
    ...(sum.rated ? ([['평균 별점', score(sum.average)]] as [string, string][]) : []),
    ...(best ? ([['올해의 영화', best.movie.title]] as [string, string][]) : []),
  ];
  const step = 74;
  const from = H - 54 - rows.length * step;
  wall(ctx, pics, PAD, 316, W - PAD * 2, from - 316 - 34);
  rows.forEach(([label, value], i) => {
    const y = from + i * step;
    ctx.fillStyle = LINE;
    ctx.fillRect(PAD, y, W - PAD * 2, 2);
    say(ctx, label, PAD, y + 49, 33, 400, SOFT);
    say(ctx, wrap(ctx, value, 600, 1, 36, 700)[0] ?? '', W - PAD, y + 49, 35, 700, INK, 'right');
  });
  return c;
}

export const toPng = (c: HTMLCanvasElement) =>
  new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('image'))), 'image/png'));

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
