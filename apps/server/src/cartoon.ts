import sharp from 'sharp';
import type { ItemFrame, TouchUp } from '@kakehashi/shared';
import { findItem, groupColours, nearest, sharpenEdge, soften, spread, tidy, type Box, type Pixels } from './cutout';

// Turns a photo of an item into a cartoon picture of it: cut out of its background, flat colours, a dark outline.
// It is always made from the real photo, so it stays her sewing machine and not just any sewing machine.
const SMALL = 200; // finding the item
const LARGE = 440; // drawing it
const PAD = 14; // room for the outline
const COLOURS = 14;
const INK = [62, 45, 36];

export interface Cartoon { image: Buffer; w: number; h: number; at: ItemFrame } // at: where the picture sits on the photo (0 to 1)
export interface Mask { photo: Pixels; item: Uint8Array }

const WHOLE: ItemFrame = { x: 0.04, y: 0.04, w: 0.92, h: 0.92 };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export function cleanFrame(f: unknown): ItemFrame {
  const v = f as Partial<ItemFrame> | undefined;
  if (!v || ![v.x, v.y, v.w, v.h].every((n) => Number.isFinite(n))) return WHOLE;
  const x = clamp(v.x!, 0, 0.95), y = clamp(v.y!, 0, 0.95);
  return { x, y, w: clamp(v.w!, 0.05, 1 - x), h: clamp(v.h!, 0.05, 1 - y) };
}
const toBox = (f: ItemFrame, w: number, h: number): Box => ({ x0: Math.round(f.x * w), y0: Math.round(f.y * h), x1: Math.round((f.x + f.w) * w), y1: Math.round((f.y + f.h) * h) });

async function pixels(photo: Buffer, side: number): Promise<Pixels> {
  const { data, info } = await sharp(photo).rotate().resize(side, side, { fit: 'inside' }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}

export async function cutOut(photo: Buffer, frame?: unknown): Promise<Mask> {
  const f = cleanFrame(frame);
  const small = await pixels(photo, SMALL), large = await pixels(photo, LARGE);
  const found = findItem(small, toBox(f, small.w, small.h));
  // Stretch the small mask over the large copy, then redraw the edge there.
  const { w, h } = large, rough = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    rough[y * w + x] = found.item[Math.min(small.h - 1, Math.floor(((y + 0.5) * small.h) / h)) * small.w + Math.min(small.w - 1, Math.floor(((x + 0.5) * small.w) / w))];
  }
  const item = found.fg ? sharpenEdge(large, soften(rough, w, h, 4), found) : Uint8Array.from(rough);
  return { photo: large, item: tidy(item, w, h) };
}

// A person's corrections, painted on the photo: rub out what does not belong, paint back what is missing.
export function applyTouchUps(mask: Mask, touches: TouchUp[]): Uint8Array {
  const { w, h } = mask.photo, item = mask.item.slice();
  for (const t of touches) {
    const r = clamp(t.r, 0.005, 0.2) * Math.max(w, h), value = t.kind === 'keep' ? 1 : 0;
    const dot = (cx: number, cy: number) => {
      for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(h - 1, cy + r); y++) for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(w - 1, cx + r); x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) item[y * w + x] = value;
      }
    };
    t.points.forEach(([x, y], i) => {
      const [px, py] = i ? t.points[i - 1] : [x, y];
      const steps = Math.max(1, Math.ceil(Math.hypot((x - px) * w, (y - py) * h) / (r / 2)));
      for (let s = 1; s <= steps; s++) dot((px + ((x - px) * s) / steps) * w, (py + ((y - py) * s) / steps) * h);
    });
  }
  return item;
}
export function cleanTouchUps(v: unknown): TouchUp[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 80).flatMap((t): TouchUp[] => {
    if (!t || !['rub', 'keep'].includes(t.kind) || !Number.isFinite(t.r) || !Array.isArray(t.points)) return [];
    const points = t.points.slice(0, 400).filter((p: unknown): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every((n) => Number.isFinite(n)))
      .map(([x, y]: [number, number]): [number, number] => [clamp(x, 0, 1), clamp(y, 0, 1)]);
    return points.length ? [{ kind: t.kind, r: t.r, points }] : [];
  });
}

// Evens out each area of colour but keeps the lines between them (a bilateral filter, only over the item).
function flatten(img: Pixels, on: Uint8Array, rounds: number): Float32Array {
  const { w, h } = img, R = 4, step: number[] = [], weight: number[] = [];
  for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) if (a * a + b * b <= R * R && (a + b) % 2 === 0) { step.push((b * w + a) * 3); weight.push(Math.exp(-(a * a + b * b) / (2 * 9 * 9))); }
  const like = Float32Array.from({ length: 768 }, (_, d) => Math.exp(-(d * d) / (2 * 38 * 38)));
  const steps = Int32Array.from(step), weights = Float32Array.from(weight), many = steps.length;
  let src = Float32Array.from(img.data);
  for (let r = 0; r < rounds; r++) {
    const out = src.slice();
    for (let y = R; y < h - R; y++) for (let i = y * w + R; i < (y + 1) * w - R; i++) {
      if (!on[i]) continue;
      const p = i * 3, pr = src[p], pg = src[p + 1], pb = src[p + 2];
      let sr = 0, sg = 0, sb = 0, s = 0;
      for (let k = 0; k < many; k++) {
        const q = p + steps[k], qr = src[q], qg = src[q + 1], qb = src[q + 2];
        const v = weights[k] * like[(Math.abs(qr - pr) + Math.abs(qg - pg) + Math.abs(qb - pb)) | 0];
        sr += qr * v; sg += qg * v; sb += qb * v; s += v;
      }
      out[p] = sr / s; out[p + 1] = sg / s; out[p + 2] = sb / s;
    }
    src = out;
  }
  return src;
}

// A little brighter and more colourful than the photo.
function lift(c: Float32Array): Float32Array {
  for (let p = 0; p < c.length; p += 3) {
    const grey = c[p] * 0.3 + c[p + 1] * 0.59 + c[p + 2] * 0.11;
    for (let a = 0; a < 3; a++) c[p + a] = clamp((grey + (c[p + a] - grey) * 1.2) * 1.12 + 8, 0, 255);
  }
  return c;
}

const ramp = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export async function drawCartoon(mask: Mask, item = mask.item): Promise<Cartoon | null> {
  const { photo } = mask, { w, h } = photo, n = w * h;
  let count = 0;
  for (let p = 0; p < n; p++) count += item[p];
  if (count < n * 0.002) return null; // nothing left to draw
  const wide = spread(item, w, h, 6);
  const colour = lift(flatten(photo, wide, 4));
  const pick = new Int32Array(count);
  for (let p = 0, k = 0; p < n; p++) if (item[p]) pick[k++] = p;
  const tones = groupColours(colour, pick, COLOURS, 10);
  const flat = Buffer.alloc(n * 3);
  for (let p = 0; p < n; p++) if (wide[p]) { const c = nearest(tones, colour[p * 3], colour[p * 3 + 1], colour[p * 3 + 2]) * 3; for (let a = 0; a < 3; a++) flat[p * 3 + a] = tones[c + a]; }
  const smooth = await sharp(flat, { raw: { width: w, height: h, channels: 3 } }).median(5).raw().toBuffer();

  const W = w + PAD * 2, H = h + PAD * 2, big = new Uint8Array(W * H);
  for (let y = 0; y < h; y++) big.set(item.subarray(y * w, (y + 1) * w), (y + PAD) * W + PAD);
  const fill = soften(Float32Array.from(big), W, H, 2), line = soften(Float32Array.from(spread(big, W, H, 4)), W, H, 1);
  const out = Buffer.alloc(W * H * 4);
  let l = W, t = H, r = 0, b = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const P = y * W + x, a = ramp(0.35, 0.65, fill[P]), all = Math.max(a, ramp(0.2, 0.8, line[P]));
    if (all < 0.02) continue;
    const p = (clamp(y - PAD, 0, h - 1) * w + clamp(x - PAD, 0, w - 1)) * 3;
    for (let c = 0; c < 3; c++) out[P * 4 + c] = smooth[p + c] * a + INK[c] * (1 - a);
    out[P * 4 + 3] = 255 * all;
    l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
  }
  const cw = r - l + 1, ch = b - t + 1;
  const image = await sharp(out, { raw: { width: W, height: H, channels: 4 } }).extract({ left: l, top: t, width: cw, height: ch }).png({ palette: true, quality: 90, effort: 8 }).toBuffer();
  return { image, w: cw, h: ch, at: { x: (l - PAD) / w, y: (t - PAD) / h, w: cw / w, h: ch / h } };
}
