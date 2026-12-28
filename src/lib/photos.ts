export class PhotoError extends Error {}

/** Decodes a photo upright. Some formats (HEIC) cannot be read by browsers. */
export async function decode(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new PhotoError('이 사진은 형식 때문에 열 수 없어요. JPG나 PNG 사진으로 올려 주세요.');
  }
}

/**
 * Shrinks a photo until it fits one cloud document (1 MiB) with room to spare. Drawing it again
 * also drops the hidden data in the file, such as where it was taken.
 */
export async function shrink(file: Blob, maxSide = 1600, maxBytes = 700_000): Promise<Blob> {
  const img = await decode(file);
  try {
    for (let side = maxSide, quality = 0.82; ; side *= 0.85, quality = Math.max(0.6, quality - 0.05)) {
      const k = Math.min(1, side / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k));
      c.height = Math.max(1, Math.round(img.height * k));
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const out = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', quality));
      if (!out) throw new PhotoError('사진을 줄이지 못했어요. 다른 사진으로 다시 시도해 주세요.');
      if (out.size <= maxBytes || side < 500) return out;
    }
  } finally {
    img.close();
  }
}
