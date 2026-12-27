/** Removes the background on this device. The model is about 40 MB the first time, then cached. */
export async function cutout(blob, onStep) {
  const { removeBackground } = await import('@imgly/background-removal');
  const png = await removeBackground(blob, { model: 'isnet_quint8', output: { format: 'image/png' }, progress: (k, a, b) => onStep(k.startsWith('fetch') ? `Getting the cutout tool, ${Math.round(a / b * 100)}%` : 'Cutting it out…') }); return trim(png);
}
export async function trim(blob, max = 700) {
  const im = await createImageBitmap(blob), k = Math.min(1, 1200 / Math.max(im.width, im.height)), w = Math.max(1, Math.round(im.width * k)), h = Math.max(1, Math.round(im.height * k)), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = -1, y1 = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 24) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < 0) throw new Error('Could not find the item in that picture. Try a plainer one.'); const W = x1 - x0 + 1, H = y1 - y0 + 1, s = Math.min(1, max / Math.max(W, H)), o = document.createElement('canvas'); o.width = Math.round(W * s) || 1; o.height = Math.round(H * s) || 1; o.getContext('2d').drawImage(c, x0, y0, W, H, 0, 0, o.width, o.height); return new Promise(r => o.toBlob(r, 'image/png'));
}
