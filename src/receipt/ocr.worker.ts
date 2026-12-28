/// <reference lib="webworker" />
/**
 * Reads Korean text from a photo entirely on the device.
 * PP-OCRv6 (small) finds the lines, PP-OCRv5 (Korean) reads them. No image leaves the phone.
 */
import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { boxesFromMap, groupRows, type TextBox } from './detect';

const FILES = { det: 9_929_594, rec: 13_488_748, wasm: 14_848_852 };
const CACHE = 'ocr-v1';
const DET_SIDE = 1280;
const REC_H = 48;

export interface OcrCell { text: string; conf: number; height: number }
export interface OcrRow { text: string; cells: OcrCell[]; height: number }
export type OcrMessage =
  | { type: 'progress'; stage: 'download' | 'read'; value: number }
  | { type: 'done'; rows: OcrRow[]; ms: number }
  | { type: 'error'; message: string };

const post = (m: OcrMessage) => self.postMessage(m);

async function fetchCached(url: string, onBytes: (n: number) => void): Promise<ArrayBuffer> {
  const cache = await self.caches?.open(CACHE).catch(() => null);
  const hit = await cache?.match(url).catch(() => undefined);
  if (hit) return hit.arrayBuffer();
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`download ${res.status}`);
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    onBytes(value.length);
  }
  const blob = new Blob(parts as BlobPart[]);
  await cache?.put(url, new Response(blob)).catch(() => undefined);
  return blob.arrayBuffer();
}

let ready: Promise<{ det: ort.InferenceSession; rec: ort.InferenceSession; dict: string[] }> | null = null;

function load(base: string) {
  ready ??= (async () => {
    const total = FILES.det + FILES.rec + FILES.wasm;
    let got = 0;
    const count = (n: number) => {
      got += n;
      post({ type: 'progress', stage: 'download', value: Math.min(1, got / total) });
    };
    const [wasm, det, rec, dict] = await Promise.all([
      fetchCached(new URL(wasmUrl, self.location.href).href, count),
      fetchCached(new URL('det.onnx', base).href, count),
      fetchCached(new URL('rec.onnx', base).href, count),
      fetchCached(new URL('dict.txt', base).href, () => undefined),
    ]);
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmBinary = wasm;
    const opt: ort.InferenceSession.SessionOptions = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
    const detSession = await ort.InferenceSession.create(det, opt);
    const recSession = await ort.InferenceSession.create(rec, opt);
    return { det: detSession, rec: recSession, dict: ['', ...new TextDecoder().decode(dict).split('\n'), ' '] };
  })();
  ready.catch(() => (ready = null));
  return ready;
}

const canvas = (w: number, h: number) => {
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return { c, ctx };
};

/** Pixels to a planar BGR tensor in [-1, 1], the layout both models were trained on. */
function toTensor(ctx: OffscreenCanvasRenderingContext2D, w: number, h: number, padW = w) {
  const { data } = ctx.getImageData(0, 0, w, h);
  const out = new Float32Array(3 * h * padW);
  const plane = h * padW;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const o = y * padW + x;
      out[o] = data[i + 2]! / 127.5 - 1;
      out[plane + o] = data[i + 1]! / 127.5 - 1;
      out[2 * plane + o] = data[i]! / 127.5 - 1;
    }
  }
  return new ort.Tensor('float32', out, [1, 3, h, padW]);
}

async function detect(session: ort.InferenceSession, img: OffscreenCanvas): Promise<TextBox[]> {
  const k = Math.min(1, DET_SIDE / Math.max(img.width, img.height));
  const w = Math.max(32, Math.round((img.width * k) / 32) * 32);
  const h = Math.max(32, Math.round((img.height * k) / 32) * 32);
  const { ctx } = canvas(w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const input = toTensor(ctx, w, h);
  const out = Object.values(await session.run({ [session.inputNames[0]!]: input }))[0]!;
  const sx = img.width / w;
  const sy = img.height / h;
  return boxesFromMap(out.data as Float32Array, w, h).map((b) => ({ ...b, cx: b.cx * sx, cy: b.cy * sy, w: b.w * sx, h: b.h * sy }));
}

async function recognize(
  m: { rec: ort.InferenceSession; dict: string[] },
  img: OffscreenCanvas,
  box: TextBox,
  turn = 0,
): Promise<Omit<OcrCell, 'height'>> {
  const [bw, bh] = turn === 90 || turn === 270 ? [box.h, box.w] : [box.w, box.h];
  const w = Math.max(16, Math.min(2400, Math.round((REC_H * bw) / bh)));
  const { ctx } = canvas(w, REC_H);
  ctx.translate(w / 2, REC_H / 2);
  ctx.scale(w / bw, REC_H / bh);
  ctx.rotate(-box.angle - (turn * Math.PI) / 180);
  ctx.translate(-box.cx, -box.cy);
  ctx.drawImage(img, 0, 0);
  const input = toTensor(ctx, w, REC_H, Math.max(320, w));
  const out = Object.values(await m.rec.run({ [m.rec.inputNames[0]!]: input }))[0]!;
  const [, steps, classes] = out.dims as [number, number, number];
  const p = out.data as Float32Array;
  let text = '';
  let conf = 0;
  let n = 0;
  let prev = 0;
  for (let t = 0; t < steps; t++) {
    let best = 0;
    let top = -Infinity;
    for (let c = 0, o = t * classes; c < classes; c++) if (p[o + c]! > top) { top = p[o + c]!; best = c; }
    if (best && best !== prev) {
      text += m.dict[best] ?? '';
      conf += top;
      n++;
    }
    prev = best;
  }
  return { text: text.normalize('NFC').trim(), conf: n ? conf / n : 0 };
}

const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

self.onmessage = async (e: MessageEvent<{ image: ImageBitmap; base: string }>) => {
  try {
    const { image, base } = e.data;
    const m = await load(base);
    const t0 = performance.now();
    const k = Math.min(1, 2200 / Math.max(image.width, image.height));
    const { c: img, ctx } = canvas(Math.round(image.width * k), Math.round(image.height * k));
    ctx.drawImage(image, 0, 0, img.width, img.height);
    image.close();
    const boxes = await detect(m.det, img);
    // Which way is up? Sample the widest lines and keep the turn that reads best.
    const sample = [...boxes].sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h)).slice(0, 4);
    const tall = sample.filter((b) => b.h > b.w * 1.5).length > sample.length / 2;
    const trial = async (turn: number) => mean(await Promise.all(sample.map(async (b) => (await recognize(m, img, b, turn)).conf)));
    let turn = 0;
    if (tall) turn = (await trial(90)) >= (await trial(270)) ? 90 : 270;
    else if (sample.length && (await trial(0)) < 0.7 && (await trial(180)) > 0.8) turn = 180;
    const items: { box: TextBox; cell: Omit<OcrCell, 'height'> }[] = [];
    for (const [i, box] of boxes.entries()) {
      const cell = await recognize(m, img, box, turn);
      if (cell.text && cell.conf >= 0.5) items.push({ box: turn ? spin(box, turn, img.width, img.height) : box, cell });
      post({ type: 'progress', stage: 'read', value: (i + 1) / boxes.length });
    }
    const rows = groupRows(items).map((r) => ({
      cells: r.cells.map((i) => ({ ...i.cell, height: i.box.h })),
      text: r.cells.map((i) => i.cell.text).join('  '),
      height: r.height,
    }));
    post({ type: 'done', rows, ms: Math.round(performance.now() - t0) });
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};

/** Re-expresses a box in the coordinates of the image turned upright. */
function spin(b: TextBox, turn: number, W: number, H: number): TextBox {
  if (turn === 180) return { ...b, cx: W - b.cx, cy: H - b.cy };
  const swap = { ...b, w: b.h, h: b.w };
  return turn === 90 ? { ...swap, cx: b.cy, cy: W - b.cx } : { ...swap, cx: H - b.cy, cy: b.cx };
}
