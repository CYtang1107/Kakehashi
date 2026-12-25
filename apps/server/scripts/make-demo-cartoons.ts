// Makes the cartoon pictures of the demo items from the demo photos, the same way the app does it on a visit:
// a frame round the item, then a few touch-ups. Usage: npx tsx scripts/make-demo-cartoons.ts
import fs from 'node:fs';
import path from 'node:path';
import type { ItemFrame, TouchUp } from '@kakehashi/shared';
import { applyTouchUps, cutOut, drawCartoon } from '../src/cartoon';

const DIR = path.resolve(__dirname, '..', 'demo');
const frame = (x0: number, y0: number, x1: number, y1: number): ItemFrame => ({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
const rub = (r: number, ...points: [number, number][]): TouchUp => ({ kind: 'rub', r, points });
const keep = (r: number, ...points: [number, number][]): TouchUp => ({ kind: 'keep', r, points });
const ITEMS: Record<string, { frame: ItemFrame; touches?: TouchUp[] }> = {
  // Paint back the red thread and the hand wheel.
  sewing: { frame: frame(0.19, 0.04, 0.82, 0.86), touches: [keep(0.022, [0.6, 0.08], [0.6, 0.14]), keep(0.024, [0.766, 0.24], [0.766, 0.37])] },
  camera: { frame: frame(0.17, 0.1, 0.73, 0.83) },
  tv: { frame: frame(0.19, 0.17, 0.89, 0.92) },
  // Rub out the floor under the sleeves and the stand.
  kimono: {
    frame: frame(0.1, 0.03, 0.92, 0.97),
    touches: [
      rub(0.02, [0.13, 0.634], [0.3, 0.634], [0.298, 0.7], [0.276, 0.75], [0.246, 0.8], [0.2, 0.848], [0.12, 0.862]),
      rub(0.05, [0.12, 0.69], [0.24, 0.69], [0.2, 0.77], [0.12, 0.79]),
      rub(0.02, [0.96, 0.634], [0.708, 0.634], [0.715, 0.7], [0.735, 0.75], [0.763, 0.8], [0.808, 0.848], [0.86, 0.872], [0.96, 0.878]),
      rub(0.05, [0.95, 0.69], [0.79, 0.69], [0.84, 0.77], [0.95, 0.79]),
      rub(0.022, [0.75, 0.655], [0.758, 0.71], [0.784, 0.765], [0.818, 0.812], [0.87, 0.845]),
      rub(0.024, [0.912, 0.05], [0.912, 0.62]),
    ],
  },
  // Rub out the floor between the legs; paint back the photo and the pens standing on the desk.
  desk: {
    frame: frame(0.06, 0.34, 0.98, 0.95),
    touches: [
      rub(0.028, [0.2, 0.612], [0.67, 0.728]), rub(0.028, [0.2, 0.68], [0.67, 0.8]), rub(0.028, [0.2, 0.75], [0.67, 0.87]), rub(0.028, [0.4, 0.86], [0.67, 0.93]),
      keep(0.022, [0.67, 0.24], [0.72, 0.24], [0.725, 0.34], [0.67, 0.34], [0.67, 0.24], [0.7, 0.3]), keep(0.026, [0.797, 0.25], [0.797, 0.35]),
    ],
  },
  sunglasses: { frame: frame(0.26, 0.03, 0.8, 0.98) },
};

(async () => {
  const sizes: Record<string, { w: number; h: number }> = {};
  for (const [id, o] of Object.entries(ITEMS)) {
    const mask = await cutOut(fs.readFileSync(path.join(DIR, `demo-${id}-photo.webp`)), o.frame);
    const c = await drawCartoon(mask, applyTouchUps(mask, o.touches ?? []));
    if (!c) throw new Error(`Nothing to draw for ${id}`);
    fs.writeFileSync(path.join(DIR, `demo-${id}-cartoon.png`), c.image);
    sizes[id] = { w: c.w, h: c.h };
    console.log(`demo-${id}-cartoon.png ${c.w}x${c.h}, ${Math.round(c.image.length / 1024)} KB`);
  }
  fs.writeFileSync(path.join(DIR, 'demo-cartoons.json'), `${JSON.stringify(sizes)}\n`);
})();
