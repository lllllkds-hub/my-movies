import type { OcrMessage, OcrRow } from './ocr.worker';

export type { OcrRow } from './ocr.worker';
export type OcrProgress = { stage: 'download' | 'read'; value: number };

let worker: Worker | null = null;
let queue: Promise<unknown> = Promise.resolve();

function run(image: ImageBitmap, onProgress?: (p: OcrProgress) => void): Promise<OcrRow[]> {
  worker ??= new Worker(new URL('./ocr.worker.ts', import.meta.url), { type: 'module' });
  const w = worker;
  return new Promise((resolve, reject) => {
    const finish = () => {
      w.onmessage = null;
      w.onerror = null;
    };
    w.onmessage = (e: MessageEvent<OcrMessage>) => {
      const m = e.data;
      if (m.type === 'progress') onProgress?.(m);
      else if (m.type === 'done') (finish(), resolve(m.rows));
      else (finish(), reject(new Error(m.message)));
    };
    w.onerror = (e) => {
      finish();
      worker = null;
      reject(new Error(e.message || 'worker failed'));
    };
    w.postMessage({ image, base: new URL('ocr/', document.baseURI).href }, [image]);
  });
}

/** Reads the text rows of a receipt or ticket photo. Runs one photo at a time. */
export async function readText(photo: Blob, onProgress?: (p: OcrProgress) => void): Promise<OcrRow[]> {
  const image = await createImageBitmap(photo, { imageOrientation: 'from-image' });
  const job = queue.then(() => run(image, onProgress));
  queue = job.catch(() => undefined);
  return job;
}
