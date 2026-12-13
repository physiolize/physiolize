import { supabase } from './supabase.js';

// Pictures are shrunk here, in the browser, before anything leaves the device. A phone camera
// hands over three or four megabytes for one face; a logo or an avatar needs a few tens of
// kilobytes, and a clinic's whole storage allowance is small. An SVG is already small and scales
// better than any bitmap, so it goes up as it is.

const BITMAP = ['image/png', 'image/jpeg', 'image/webp'];
export const PICTURE_TYPES = [...BITMAP, 'image/svg+xml'];
export const MAX_PICTURE = 2 * 1024 * 1024;

function toBlob(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Gives back { blob, ext, type } ready to upload, or throws with a key the page can translate. */
export async function shrinkPicture(file, max = 512) {
  if (!file) throw new Error('picture_missing');
  if (file.size > MAX_PICTURE) throw new Error('picture_too_big');
  if (file.type === 'image/svg+xml') return { blob: file, ext: 'svg', type: file.type };
  if (!BITMAP.includes(file.type)) throw new Error('picture_type');

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();

  // WebP keeps transparency and is the smallest of the three. Older browsers hand back nothing
  // for it, and then PNG does the job.
  let blob = await toBlob(canvas, 'image/webp', 0.9);
  if (blob && blob.type === 'image/webp') return { blob, ext: 'webp', type: 'image/webp' };
  blob = await toBlob(canvas, 'image/png');
  if (!blob) throw new Error('picture_failed');
  return { blob, ext: 'png', type: 'image/png' };
}

/** Shrinks the picture, puts it in the bucket, and gives back the path to keep on the row.
 *  The name is random, so replacing a picture never serves the old one from a cache. */
export async function uploadPicture({ bucket, dir, file, max = 512 }) {
  const { blob, ext, type } = await shrinkPicture(file, max);
  const path = `${dir}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(path, blob, { contentType: type, upsert: false });
  if (error) throw error;
  return path;
}

/** Takes the old file away once the row no longer points at it. A failure here is not worth
 *  telling anybody about: the picture is already gone from the screen. */
export async function forgetPicture(bucket, path) {
  if (!path) return;
  await supabase.storage.from(bucket).remove([path]).catch(() => null);
}
