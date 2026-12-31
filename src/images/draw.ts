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

function stars(ctx: Ctx, value: number, x: number, y: number, size: number, off = LINE) {
  const path = new Path2D(STAR_PATH);
  for (let i = 0; i < 5; i++) {
    ctx.save();
    ctx.translate(x + i * size * 1.06, y);
    ctx.scale(size / 24, size / 24);
    ctx.fillStyle = off;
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
  stars: number;
  /** Who directed it. */
  by: string;
  entry?: Entry;
}

/** The best films of a year: the first one large, on the colours of its poster, the others in rows of three. */
export async function drawTop(films: TopFilm[], year: number): Promise<HTMLCanvasElement> {
  const side = 56;
  const gap = 22;
  const cell = (W - side * 2 - gap * 2) / 3;
  const top = 216;
  const tall = 330;
  const row = 436;
  const pw = 205;
  const ph = pw * 1.5;
  const height = top + tall + 66 + Math.ceil((films.length - 1) / 3) * row;
  const [{ c, ctx }, pics] = await Promise.all([sheet(height, '#f2f2f7'), loadPics(films, true)]);
  /** One line, set smaller before it is cut. */
  const line = (text: string, x: number, y: number, max: number, size: number, weight: number, colour: string) => {
    const s = Math.max(size * 0.8, fit(ctx, text, max, size, weight));
    say(ctx, wrap(ctx, text, max, 1, s, weight)[0] ?? '', x, y, s, weight, colour);
  };

  say(ctx, `${year}년 개봉작`, side + 2, 92, 34, 600, SOFT);
  say(ctx, `내 별점 TOP ${films.length}`, side - 3, 180, 84, 800);
  say(ctx, APP_NAME, W - side, 180, 34, 600, SOFT, 'right');

  const [best, ...others] = films;
  const [{ img }] = pics as [Pic];
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(side, top, W - side * 2, tall, 36);
  ctx.clip();
  ctx.fillStyle = `hsl(${titleHue(best!.movie.title)} 22% 38%)`;
  ctx.fillRect(side, top, W - side * 2, tall);
  if (img) {
    // Made tiny and large again, nothing is left of a poster but its colours.
    let from: CanvasImageSource = img;
    for (const [w, h] of [[24, 36], [6, 9], [48, 72], [384, 576]] as const) {
      const small = new OffscreenCanvas(w, h);
      const s = small.getContext('2d')!;
      s.imageSmoothingQuality = 'high';
      s.drawImage(from, 0, 0, w, h);
      from = small;
    }
    const w = W - side * 2;
    ctx.drawImage(from, side, top + tall / 2 - w * 0.75, w, w * 1.5);
  }
  ctx.fillStyle = 'rgba(0,0,0,.52)';
  ctx.fillRect(side, top, W - side * 2, tall);
  ctx.restore();
  poster(ctx, pics[0]!, side + 28, top + 28, (tall - 56) / 1.5, 'rgba(255,255,255,.4)');

  const left = side + 28 + (tall - 56) / 1.5 + 38;
  const room = W - side - 40 - left;
  const big = wrap(ctx, best!.movie.title, room - 52, 2, 64, 800).length > 1 ? 52 : 64;
  const lines = wrap(ctx, best!.movie.title, room - big * 0.8, 2, big, 800);
  let y = top + tall / 2 - (lines.length * big * 1.18 + 44 + 62) / 2 + big * 0.92;
  say(ctx, '1', left, y, big, 800, '#fff');
  lines.forEach((l, i) => say(ctx, l, left + big * 0.8, y + i * big * 1.18, big, 800, '#fff'));
  y += (lines.length - 1) * big * 1.18 + 48;
  line(best!.by, left, y, room, 31, 500, 'rgba(255,255,255,.86)');
  stars(ctx, best!.stars, left, y + 26, 38, 'rgba(255,255,255,.32)');
  say(ctx, score(best!.stars), left + 38 * 5.3 + 14, y + 58, 38, 700, '#fff');

  others.forEach((f, i) => {
    const x = side + (i % 3) * (cell + gap);
    const cy = top + tall + 44 + Math.floor(i / 3) * row;
    poster(ctx, pics[i + 1]!, x, cy, pw);
    // Its place and my stars stand beside the poster.
    const tx = x + pw + 16;
    const place = `${i + 2}`;
    say(ctx, place, tx - 3, cy + ph - 46, fit(ctx, place, cell - pw - 14, 88, 800), 800, RED);
    star(ctx, tx - 1, cy + ph - 28, 28, STAR);
    say(ctx, score(f.stars), tx + 33, cy + ph - 4, 29, 700);
    line(f.movie.title, x, cy + ph + 46, cell, 34, 700, INK);
    line(f.by, x, cy + ph + 84, cell, 28, 400, SOFT);
  });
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
