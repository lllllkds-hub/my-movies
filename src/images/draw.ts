import { APP_NAME } from '../config';
import { monthNo, shortDate, WEEKDAYS } from '../lib/dates';
import { fitGrid } from '../lib/grid';
import { recap } from '../lib/recap';
import { hours, inMonth, inYear, score, summarize } from '../lib/stats';
import type { Entry, Movie } from '../lib/types';
import { titleHue } from '../ui/parts';
import { posterImage } from './load';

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
type Pic = { movie: Movie; img: HTMLImageElement | null };

const font = (size: number, weight = 400) => `${weight} ${size}px "Pretendard Variable", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;

const loadPics = (films: { movie: Movie; entry?: Entry }[], big = false): Promise<Pic[]> =>
  Promise.all(films.map(async (f) => ({ movie: f.movie, img: await posterImage(f, big ? 'w500' : 'w342') })));
const recordPics = (entries: Entry[], big = false) => loadPics(entries.map((entry) => ({ movie: entry.movie, entry })), big);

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

function poster(ctx: Ctx, { movie, img }: Pic, x: number, y: number, w: number, edge = 'rgba(0,0,0,.08)') {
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
    ctx.fillStyle = `hsl(${titleHue(movie.title)} 22% 38%)`;
    ctx.fillRect(x, y, w, h);
    const size = w * 0.13;
    wrap(ctx, movie.title, w * 0.8, 4, size, 600).forEach((l, i) => say(ctx, l, x + w * 0.1, y + w * 0.24 + i * size * 1.3, size, 600, '#fff'));
  }
  ctx.restore();
  ctx.strokeStyle = edge;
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

function star(ctx: Ctx, x: number, y: number, size: number, colour: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.fillStyle = colour;
  ctx.fill(new Path2D(STAR_PATH));
  ctx.restore();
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

async function sheet(height = H, ground = '#fff') {
  await Promise.all([400, 600, 700, 800].map((w) => document.fonts.load(font(40, w), `${APP_NAME} 2026`)));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = height;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, W, height);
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
  const [{ c, ctx }, pics] = await Promise.all([sheet(), recordPics(entries, entries.length <= 4)]);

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

const TALL = 1920;

/** One text size for a line that has to fit: the largest up to `size`. */
function fit(ctx: Ctx, text: string, max: number, size: number, weight: number) {
  const w = width(ctx, text, size, weight);
  return w > max ? Math.floor((size * max) / w) : size;
}

/** The year as a cinema ticket, for a phone screen or a story: the film of the year, the numbers and a bar code of films. */
async function drawTicket(all: Entry[], year: number) {
  const r = recap(all, year, `${year}-12-31`);
  const { sum } = r;
  const front = r.best ?? r.top[0] ?? r.list.at(-1)!;
  const [{ c, ctx }, [pic]] = await Promise.all([sheet(TALL, RED), recordPics([front], true)]);
  const x = 80;
  const y = 130;
  const w = W - x * 2;
  const h = 1660;
  const cut = 1348;
  const pad = 60;
  const left = x + pad;
  const right = x + w - pad;

  ctx.save();
  ctx.shadowColor = 'rgba(90,0,10,.35)';
  ctx.shadowBlur = 70;
  ctx.shadowOffsetY = 26;
  ctx.fillStyle = '#fff';
  // Once round the ticket, with a bite out of each side where it tears.
  const round = 52;
  ctx.beginPath();
  ctx.moveTo(x + round, y);
  ctx.arcTo(x + w, y, x + w, y + h, round);
  ctx.arc(x + w, cut, 38, -Math.PI / 2, Math.PI / 2, true);
  ctx.arcTo(x + w, y + h, x, y + h, round);
  ctx.arcTo(x, y + h, x, y, round);
  ctx.arc(x, cut, 38, Math.PI / 2, -Math.PI / 2, true);
  ctx.arcTo(x, y, x + w, y, round);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#d1d1d6';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.setLineDash([1, 19]);
  ctx.beginPath();
  ctx.moveTo(x + 66, cut);
  ctx.lineTo(x + w - 62, cut);
  ctx.stroke();
  ctx.setLineDash([]);

  say(ctx, `${APP_NAME} 연말 리캡`, left, y + 100, 34, 600, RED);
  say(ctx, `${year}`, left - 6, y + 250, 164, 800);
  star(ctx, right - 104, y + 128, 108, RED);

  // The numbers, in a grid of two columns.
  const cells = (
    [
      ['본 영화', `${sum.count}편`],
      ['함께한 시간', sum.minutes && hours(sum.minutes)],
      ['가장 많이 본 달', `${r.topMonths.slice(0, 2).map((m) => `${m + 1}월`).join('·')} ${r.months[r.topMonths[0]!]!.length}편`],
      ['가장 많이 본 요일', r.topDays.length < 3 && `${r.topDays.map((d) => WEEKDAYS[d]).join('·')}요일`],
      ['가장 많이 본 장르', sum.genres[0]?.name],
      ['가장 많이 본 곳', sum.places[0]?.name],
      ['평균 별점', sum.rated && score(sum.average)],
      ['자주 앉은 줄', r.seats && r.seats.films > 2 && r.seats.top.length < 3 && r.seats.top.join(', ')],
    ] as const
  ).flatMap(([label, value]) => (value ? [[label, value] as const] : [])).slice(0, 6);
  // The film of the year takes the room that the numbers leave.
  const top = y + 316;
  const pw = cells.length > 4 ? 300 : 385;
  poster(ctx, pic!, left, top, pw);
  const tx = left + pw + 44;
  const room = right - tx;
  const lines = wrap(ctx, front.movie.title, room, 3, 52, 700);
  let ty = top + 42;
  if (r.best || front.rating) {
    say(ctx, r.best ? '올해의 영화' : '별점이 가장 높은 영화', tx, ty, 32, 600, RED);
    ty += 24;
  }
  lines.forEach((l) => say(ctx, l, tx, (ty += 62), 52, 700));
  if (front.rating) {
    stars(ctx, front.rating, tx, ty + 30, 42);
    ty += 74;
  }
  if (front.review) wrap(ctx, front.review, room, Math.max(1, Math.floor((top + pw * 1.5 - ty) / 48)), 34).forEach((l) => say(ctx, l, tx, (ty += 48), 34, 400, SOFT));

  const col = (right - left) / 2;
  cells.forEach(([label, value], i) => {
    const cx = left + (i % 2) * col;
    const cy = top + pw * 1.5 + 80 + Math.floor(i / 2) * 130;
    say(ctx, label, cx, cy, 32, 500, SOFT);
    const size = Math.max(34, fit(ctx, value, col - 30, 50, 700));
    say(ctx, wrap(ctx, value, col - 30, 1, size, 700)[0]!, cx, cy + 59, size, 700);
  });

  // Every film is one line of the bar code, as thick as it was long.
  const from = cut + 74;
  const bars = r.list.map((e) => e.movie.runtime ?? 110);
  const long = bars.reduce((a, b) => a + b, 0);
  // 52% ink. A few films make a short code instead of thick beams.
  const unit = Math.min(((right - left) * 0.52) / long, 0.24);
  const gap = (long * unit * 0.48) / 0.52 / Math.max(1, bars.length - 1);
  let bx = left;
  ctx.fillStyle = INK;
  for (const b of bars) {
    ctx.fillRect(bx, from, b * unit, 200);
    bx += b * unit + gap;
  }
  say(ctx, r.audience, left, from + 280, fit(ctx, r.audience, 520, 40, 700), 700);
  say(ctx, `한 줄이 영화 한 편이에요`, right, from + 278, 30, 400, SOFT, 'right');
  return c;
}

/** Every poster of the year. */
async function drawWall(all: Entry[], year: number) {
  const entries = inYear(all, year);
  const sum = summarize(entries);
  const [{ c, ctx }, pics] = await Promise.all([sheet(), recordPics(entries)]);
  say(ctx, `${year}`, PAD - 6, 196, 150, 800);
  say(ctx, APP_NAME, W - PAD, 120, 34, 600, SOFT, 'right');
  say(ctx, [`영화 ${sum.count}편`, sum.minutes && hours(sum.minutes)].filter(Boolean).join(', '), W - PAD, 190, 42, 700, INK, 'right');
  wall(ctx, pics, PAD, 256, W - PAD * 2, H - 256 - PAD);
  return c;
}

/** The end credits: every film with its day, in the order it was seen. */
async function drawCredits(all: Entry[], year: number) {
  const entries = inYear(all, year);
  const sum = summarize(entries);
  // More films, more columns, and at last a longer picture, so that the names stay readable.
  const cols = entries.length > 70 ? 3 : entries.length > 30 ? 2 : 1;
  const perCol = Math.ceil(entries.length / cols);
  const top = 400;
  const room = Math.max(1290, perCol * 36);
  const height = TALL - 1290 + room;
  const { c, ctx } = await sheet(height, INK);
  const grey = '#98989f';
  say(ctx, `${year}`, W / 2, 250, 170, 800, '#fff', 'center');
  say(ctx, '등장 순서', W / 2, 330, 34, 500, grey, 'center');

  const line = Math.min(58, room / perCol);
  const size = Math.min(38, line * 0.72);
  const side = 72;
  const colW = (W - side * 2 + 16) / cols;
  entries.forEach((e, i) => {
    const cy = top + (room - perCol * line) / 2 + (i % perCol) * line + line * 0.7;
    const day = shortDate(e.date);
    if (cols === 1) {
      say(ctx, day, W / 2 - 150, cy, size, 400, grey, 'right');
      say(ctx, wrap(ctx, e.movie.title, 610, 1, size, 600)[0] ?? '', W / 2 - 116, cy, size, 600, '#fff');
      return;
    }
    const cx = side + Math.floor(i / perCol) * colW;
    const dayW = size * 2.95;
    say(ctx, day.replace('월 ', '.').replace('일', ''), cx, cy, size, 400, grey);
    say(ctx, wrap(ctx, e.movie.title, colW - dayW - 16, 1, size, 600)[0] ?? '', cx + dayW, cy, size, 600, '#fff');
  });
  say(ctx, [`${sum.count}편`, sum.minutes && `${sum.minutes.toLocaleString('ko')}분`].filter(Boolean).join(', '), W / 2, height - 140, 40, 700, '#fff', 'center');
  say(ctx, APP_NAME, W / 2, height - 84, 30, 500, grey, 'center');
  return c;
}

export interface TopFilm {
  movie: Movie;
  /** Who directed it. */
  by: string;
  entry?: Entry;
}

/** Instagram lays the profile and the answer box over so much of a story, above and below. */
const COVERED = 250;

/** Nothing but the colours of a poster, strong, and dark enough for white text. */
function colours(img: CanvasImageSource) {
  // Made tiny and large again, its shapes are gone.
  const sized = (from: CanvasImageSource, w: number, h: number) => {
    const c = new OffscreenCanvas(w, h);
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(from, 0, 0, w, h);
    return { c, ctx };
  };
  const tiny = sized(sized(img, 24, 36).c, 6, 9);
  const area = tiny.ctx.getImageData(0, 0, 6, 9);
  const px = area.data;
  const light = (i: number) => 0.3 * px[i]! + 0.59 * px[i + 1]! + 0.11 * px[i + 2]!;
  let brightest = 1;
  for (let i = 0; i < px.length; i += 4) brightest = Math.max(brightest, light(i));
  const dim = Math.min(0.7, 84 / brightest);
  for (let i = 0; i < px.length; i += 4) {
    const l = light(i);
    for (let k = i; k < i + 3; k++) px[k] = (l + (px[k]! - l) * 1.5) * dim;
  }
  tiny.ctx.putImageData(area, 0, 0);
  return sized(sized(tiny.c, 48, 72).c, 384, 576).c;
}

/** The best films of a year as a story, on the colours of the first poster: the first film large, the last ones small. */
export async function drawTop(films: TopFilm[], year: number): Promise<HTMLCanvasElement> {
  const [{ c, ctx }, pics] = await Promise.all([sheet(TALL, '#1c1c1e'), loadPics(films, true)]);
  const [first, ...others] = films;
  const side = 60;
  const wide = W - side * 2;
  const soft = 'rgba(255,255,255,.76)';

  const { img } = pics[0]!;
  if (img) {
    const w = (TALL * 2) / 3;
    ctx.drawImage(colours(img), (W - w) / 2, 0, w, TALL);
  } else {
    ctx.fillStyle = `hsl(${titleHue(first!.movie.title)} 22% 26%)`;
    ctx.fillRect(0, 0, W, TALL);
  }

  // The others stand in one or two rows below the first, each row a little smaller than the one before.
  const n = others.length;
  const gap = 20;
  const rows = (n > 5 ? [Math.floor(n / 2), Math.ceil(n / 2)] : n ? [n] : []).map((count, r) => {
    const from = r ? Math.floor(n / 2) : 0;
    const w = (wide - (count - 1) * gap) / count;
    const size = count > 4 ? 27 : 31;
    return { from, count, w, size };
  });
  const head = 172;
  const room = TALL - COVERED * 2 - head;
  const below = 44;
  let cap = 330;
  let tall = 0;
  let plan: { from: number; count: number; w: number; size: number; titles: string[][]; h: number }[] = [];
  // Two rows of three would be too tall: their posters shrink until the first film has enough room.
  for (; ; cap -= 6) {
    plan = rows.map((r) => {
      const w = Math.min(r.w, cap);
      const titles = others.slice(r.from, r.from + r.count).map((f) => wrap(ctx, f.movie.title, w, 2, r.size, 700));
      return { ...r, w, titles, h: w * 1.5 + 14 + Math.max(...titles.map((t) => t.length)) * r.size * 1.24 };
    });
    tall = Math.min(640, room - plan.reduce((sum, r) => sum + below + r.h, 0));
    if (tall >= 380 || cap < 160) break;
  }
  const used = head + tall + plan.reduce((sum, r) => sum + below + r.h, 0);
  let y = COVERED + (TALL - COVERED * 2 - used) / 2;

  say(ctx, `${year}년 개봉작`, side, y + 32, 36, 600, soft);
  say(ctx, `내가 뽑은 TOP ${films.length}`, side - 4, y + 118, 88, 800, '#fff');
  say(ctx, APP_NAME, W - side, y + 118, 32, 600, soft, 'right');
  y += head;

  const lit = 'rgba(255,255,255,.22)';
  const shade = (x: number, top: number, w: number) => {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.4)';
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 14;
    ctx.beginPath();
    ctx.roundRect(x, top, w, w * 1.5, Math.min(18, w * 0.06));
    ctx.fill();
    ctx.restore();
  };

  const pw = tall / 1.5;
  shade(side, y, pw);
  poster(ctx, pics[0]!, side, y, pw, lit);
  const left = side + pw + 44;
  const right = W - side - left;
  const big = wrap(ctx, first!.movie.title, right, 3, 72, 800).length > 2 ? 56 : 72;
  const lines = wrap(ctx, first!.movie.title, right, 3, big, 800);
  const by = wrap(ctx, first!.by, right, 1, 34, 500)[0];
  let ty = y + tall - 10 - (by ? 56 : 0) - (lines.length - 1) * big * 1.16;
  say(ctx, '1', left - 8, ty - big * 1.12, 190, 800, '#fff');
  lines.forEach((l, i) => say(ctx, l, left, ty + i * big * 1.16, big, 800, '#fff'));
  ty += (lines.length - 1) * big * 1.16;
  if (by) say(ctx, by, left, ty + 56, 34, 500, soft);
  y += tall + below;

  for (const { from, w, size, titles, h } of plan) {
    titles.forEach((title, i) => {
      const x = side + i * (w + gap);
      const ph = w * 1.5;
      shade(x, y, w);
      poster(ctx, pics[from + i + 1]!, x, y, w, lit);
      // The place stands on the foot of the poster, which is darkened for it.
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, w, ph, Math.min(18, w * 0.06));
      ctx.clip();
      const dark = ctx.createLinearGradient(0, y + ph * 0.52, 0, y + ph);
      dark.addColorStop(0, 'rgba(0,0,0,0)');
      dark.addColorStop(1, 'rgba(0,0,0,.78)');
      ctx.fillStyle = dark;
      ctx.fillRect(x, y, w, ph);
      ctx.restore();
      say(ctx, `${from + i + 2}`, x + w * 0.06, y + ph - w * 0.08, w * 0.42, 800, '#fff');
      title.forEach((l, k) => say(ctx, l, x, y + ph + 14 + size * (0.88 + k * 1.24), size, 700, '#fff'));
    });
    y += h + below;
  }
  return c;
}

export const drawYear = { ticket: drawTicket, wall: drawWall, credits: drawCredits };

export const toPng = (c: HTMLCanvasElement) =>
  new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('image'))), 'image/png'));

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
