// Cuts an item out of a photo. A person draws a frame round the item; everything outside the frame is
// background, and inside it the colours decide (GrabCut: colour models for item and background, then the
// cheapest outline between them). It runs on this server: no photo is sent to anyone else.

export interface Pixels { data: Uint8Array | Buffer; w: number; h: number } // RGB, 3 bytes a pixel
export interface Box { x0: number; y0: number; x1: number; y1: number } // in pixels, x1 and y1 not included

// ---------- Colour model: five overlapping colour clouds ----------
const K = 5;
interface Clouds { weight: Float64Array; mean: Float64Array; inv: Float64Array; norm: Float64Array }

function learn(px: Uint8Array | Buffer, pick: Int32Array, comp: Uint8Array): Clouds {
  const n = new Float64Array(K), mean = new Float64Array(K * 3), cov = new Float64Array(K * 9);
  for (const p of pick) {
    const k = comp[p]; n[k]++;
    for (let a = 0; a < 3; a++) {
      mean[k * 3 + a] += px[p * 3 + a];
      for (let b = a; b < 3; b++) cov[k * 9 + a * 3 + b] += px[p * 3 + a] * px[p * 3 + b];
    }
  }
  const out: Clouds = { weight: new Float64Array(K), mean, inv: new Float64Array(K * 9), norm: new Float64Array(K) };
  for (let k = 0; k < K; k++) {
    if (!n[k]) continue;
    out.weight[k] = n[k] / pick.length;
    for (let a = 0; a < 3; a++) mean[k * 3 + a] /= n[k];
    const c = (a: number, b: number) => cov[k * 9 + Math.min(a, b) * 3 + Math.max(a, b)] / n[k] - mean[k * 3 + a] * mean[k * 3 + b] + (a === b ? 1 : 0);
    const [a, b, d, e, f, g] = [c(0, 0), c(0, 1), c(0, 2), c(1, 1), c(1, 2), c(2, 2)];
    const det = Math.max(1e-6, a * (e * g - f * f) - b * (b * g - f * d) + d * (b * f - e * d));
    out.inv.set([e * g - f * f, d * f - b * g, b * f - d * e, d * f - b * g, a * g - d * d, b * d - a * f, b * f - d * e, b * d - a * f, a * e - b * b].map((v) => v / det), k * 9);
    out.norm[k] = out.weight[k] / Math.sqrt(det);
  }
  return out;
}

function cloudChance(c: Clouds, k: number, r: number, g: number, b: number): number {
  if (!c.weight[k]) return 0;
  const x = r - c.mean[k * 3], y = g - c.mean[k * 3 + 1], z = b - c.mean[k * 3 + 2], i = c.inv, o = k * 9;
  return c.norm[k] * Math.exp(-0.5 * (x * (i[o] * x + i[o + 1] * y + i[o + 2] * z) + y * (i[o + 3] * x + i[o + 4] * y + i[o + 5] * z) + z * (i[o + 6] * x + i[o + 7] * y + i[o + 8] * z)));
}
const cost = (c: Clouds, r: number, g: number, b: number) => {
  let s = 0;
  for (let k = 0; k < K; k++) s += cloudChance(c, k, r, g, b);
  return -Math.log(Math.max(s, 1e-12));
};

// First guess: split the pixels into K colour groups (same starting points every time, so results repeat).
export function groupColours(px: Uint8Array | Buffer | Float32Array, pick: Int32Array, k: number, rounds = 8): Float64Array {
  const at = (p: number, a: number) => px[p * 3 + a];
  const cen = new Float64Array(k * 3), near = new Float64Array(pick.length).fill(Infinity);
  let from = pick[pick.length >> 1];
  for (let c = 0; c < k; c++) {
    cen.set([at(from, 0), at(from, 1), at(from, 2)], c * 3);
    let far = -1;
    for (let i = 0; i < pick.length; i++) {
      const p = pick[i], d = (at(p, 0) - cen[c * 3]) ** 2 + (at(p, 1) - cen[c * 3 + 1]) ** 2 + (at(p, 2) - cen[c * 3 + 2]) ** 2;
      if (d < near[i]) near[i] = d;
      if (near[i] > far) { far = near[i]; from = p; }
    }
  }
  const sum = new Float64Array(k * 4);
  for (let r = 0; r < rounds; r++) {
    sum.fill(0);
    for (const p of pick) {
      const c = nearest(cen, at(p, 0), at(p, 1), at(p, 2));
      sum[c * 4] += at(p, 0); sum[c * 4 + 1] += at(p, 1); sum[c * 4 + 2] += at(p, 2); sum[c * 4 + 3]++;
    }
    for (let c = 0; c < k; c++) if (sum[c * 4 + 3]) for (let a = 0; a < 3; a++) cen[c * 3 + a] = sum[c * 4 + a] / sum[c * 4 + 3];
  }
  return cen;
}
export function nearest(cen: Float64Array, r: number, g: number, b: number): number {
  let best = 0, bd = Infinity;
  for (let c = 0; c * 3 < cen.length; c++) {
    const d = (r - cen[c * 3]) ** 2 + (g - cen[c * 3 + 1]) ** 2 + (b - cen[c * 3 + 2]) ** 2;
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

// ---------- The cheapest outline: max-flow on the pixel grid (Boykov and Kolmogorov's method) ----------
// pull > 0 leans to the item, pull < 0 to the background. link[p * 8 + d] is the cost of cutting between
// p and its neighbour in direction d; the opposite direction is 7 - d. The outer edge has no links.
const TERMINAL = 8, NONE = 9;
function minCut(w: number, h: number, pull: Float64Array, link: Float64Array): Uint8Array {
  const n = w * h, off = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1];
  const tree = new Uint8Array(n), parent = new Uint8Array(n).fill(NONE), stamp = new Int32Array(n), dist = new Int32Array(n);
  const queued = new Uint8Array(n);
  let active: number[] = [], head = 0, time = 0;
  const wake = (p: number) => { if (!queued[p]) { queued[p] = 1; active.push(p); } };
  for (let p = 0; p < n; p++) if (pull[p]) { tree[p] = pull[p] > 0 ? 1 : 2; parent[p] = TERMINAL; dist[p] = 1; wake(p); }
  const orphans: number[] = [];

  const augment = (a: number, d: number) => {
    const b = a + off[d];
    let f = link[a * 8 + d];
    let i = a;
    for (; parent[i] !== TERMINAL; i += off[parent[i]]) f = Math.min(f, link[(i + off[parent[i]]) * 8 + 7 - parent[i]]);
    f = Math.min(f, pull[i]);
    for (i = b; parent[i] !== TERMINAL; i += off[parent[i]]) f = Math.min(f, link[i * 8 + parent[i]]);
    f = Math.min(f, -pull[i]);
    link[a * 8 + d] -= f; link[b * 8 + 7 - d] += f;
    for (i = a; parent[i] !== TERMINAL;) {
      const pd = parent[i], j = i + off[pd];
      link[i * 8 + pd] += f;
      if ((link[j * 8 + 7 - pd] -= f) <= 0) { parent[i] = NONE; orphans.push(i); }
      i = j;
    }
    if ((pull[i] -= f) <= 0) { pull[i] = 0; parent[i] = NONE; orphans.push(i); }
    for (i = b; parent[i] !== TERMINAL;) {
      const pd = parent[i], j = i + off[pd];
      link[j * 8 + 7 - pd] += f;
      if ((link[i * 8 + pd] -= f) <= 0) { parent[i] = NONE; orphans.push(i); }
      i = j;
    }
    if ((pull[i] += f) >= 0) { pull[i] = 0; parent[i] = NONE; orphans.push(i); }
  };
  // How far a pixel is from its end of the tree, or 0 when its branch has been cut off.
  const root = (q: number): number => {
    let d = 0, i = q;
    for (;;) {
      if (stamp[i] === time) { d += dist[i]; break; }
      if (parent[i] === NONE) return 0;
      d++;
      if (parent[i] === TERMINAL) { stamp[i] = time; dist[i] = 1; break; }
      i += off[parent[i]];
    }
    const total = d;
    for (i = q; stamp[i] !== time; i += off[parent[i]]) { stamp[i] = time; dist[i] = d--; }
    return total;
  };
  const adopt = (p: number) => {
    const side = tree[p];
    let best = NONE, bd = Infinity;
    for (let d = 0; d < 8; d++) {
      const q = p + off[d];
      if (!(side === 1 ? link[q * 8 + 7 - d] : link[p * 8 + d]) || tree[q] !== side) continue;
      const far = root(q);
      if (far && far < bd) { bd = far; best = d; }
    }
    if (best !== NONE) { parent[p] = best; stamp[p] = time; dist[p] = bd + 1; return; }
    for (let d = 0; d < 8; d++) {
      const q = p + off[d];
      if (q < 0 || q >= n || tree[q] !== side) continue;
      if (side === 1 ? link[q * 8 + 7 - d] : link[p * 8 + d]) wake(q);
      if (parent[q] === 7 - d) { parent[q] = NONE; orphans.push(q); }
    }
    tree[p] = 0;
  };

  while (head < active.length) {
    const p = active[head];
    let hit = -1;
    if (tree[p]) {
      for (let d = 0; d < 8; d++) {
        const q = p + off[d];
        if (!(tree[p] === 1 ? link[p * 8 + d] : link[q * 8 + 7 - d])) continue;
        if (!tree[q]) { tree[q] = tree[p]; parent[q] = 7 - d; stamp[q] = stamp[p]; dist[q] = dist[p] + 1; wake(q); }
        else if (tree[q] !== tree[p]) { hit = d; break; }
      }
    }
    if (hit < 0) {
      queued[p] = 0; head++;
      if (head > 50000) { active = active.slice(head); head = 0; }
      continue;
    }
    time++;
    if (tree[p] === 1) augment(p, hit); else augment(p + off[hit], 7 - hit);
    while (orphans.length) adopt(orphans.pop()!);
  }
  const item = new Uint8Array(n);
  for (let p = 0; p < n; p++) item[p] = tree[p] === 1 ? 1 : 0;
  return item;
}

// Cutting where the colour changes is cheap; cutting through one even colour is expensive.
function links(img: Pixels, fixed?: Uint8Array): Float64Array {
  const { data, w, h } = img, out = new Float64Array(w * h * 8);
  const dirs = [[1, 0, 4], [-1, 1, 5], [0, 1, 6], [1, 1, 7]];
  const diff = (p: number, q: number) => (data[p * 3] - data[q * 3]) ** 2 + (data[p * 3 + 1] - data[q * 3 + 1]) ** 2 + (data[p * 3 + 2] - data[q * 3 + 2]) ** 2;
  let sum = 0, n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (const [a, b] of dirs) {
    if (x + a < 0 || x + a >= w || y + b >= h) continue;
    sum += diff(y * w + x, (y + b) * w + x + a); n++;
  }
  const beta = 1 / Math.max(1e-6, (2 * sum) / n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (const [a, b, d] of dirs) {
    if (x + a < 0 || x + a >= w || y + b >= h) continue;
    const p = y * w + x, q = (y + b) * w + x + a;
    if (fixed && fixed[p] && fixed[q]) continue;
    out[p * 8 + d] = out[q * 8 + 7 - d] = (50 / (a && b ? Math.SQRT2 : 1)) * Math.exp(-beta * diff(p, q));
  }
  return out;
}

const SURE = 1e6;
function where(n: number, yes: (p: number) => boolean) {
  const out = new Int32Array(n);
  let k = 0;
  for (let p = 0; p < n; p++) if (yes(p)) out[k++] = p;
  return out.subarray(0, k);
}

// People draw the frame round the item, so the middle of it is probably the item and its corners probably are
// not. This leans each pixel that way: +lean in the middle, 0 on the oval that fills the frame, less in the corners.
const lean = (box: Box, x: number, y: number, by: number) => {
  const a = (2 * x - box.x0 - box.x1) / (box.x1 - box.x0), b = (2 * y - box.y0 - box.y1) / (box.y1 - box.y0);
  return by * (1 - a * a - b * b);
};

// The item inside the frame, found on a small copy of the photo. Returns the mask and the colour models.
const LEAN = 4, NEAR = 0.2; // chosen by comparing settings on the demo photos
export function findItem(img: Pixels, box: Box, rounds = 5) {
  const { data, w, h } = img, n = w * h;
  const inside = new Uint8Array(n);
  for (let y = Math.max(1, box.y0); y < Math.min(h - 1, box.y1); y++) for (let x = Math.max(1, box.x0); x < Math.min(w - 1, box.x1); x++) inside[y * w + x] = 1;
  // Only what is close to the frame teaches the background colours; the far side of the room would mislead.
  const near = spread(inside, w, h, Math.max(4, NEAR * Math.max(box.x1 - box.x0, box.y1 - box.y0)));
  let item: Uint8Array = inside.slice();
  const comp = new Uint8Array(n), base = links(img);
  let fg!: Clouds, bg!: Clouds;
  for (let r = 0; r < rounds; r++) {
    const f = where(n, (p) => item[p] === 1), b = where(n, (p) => item[p] === 0 && near[p] === 1);
    if (f.length < 20 || b.length < 20) break;
    for (const [pick, old] of [[f, fg], [b, bg]] as const) {
      const cen = r === 0 ? groupColours(data, pick, K) : null;
      for (const p of pick) {
        const [x, y, z] = [data[p * 3], data[p * 3 + 1], data[p * 3 + 2]];
        if (cen) { comp[p] = nearest(cen, x, y, z); continue; }
        let best = 0, bv = -1;
        for (let k = 0; k < K; k++) { const v = cloudChance(old, k, x, y, z); if (v > bv) { bv = v; best = k; } }
        comp[p] = best;
      }
    }
    fg = learn(data, f, comp); bg = learn(data, b, comp);
    const pull = new Float64Array(n);
    for (let p = 0; p < n; p++) pull[p] = inside[p] ? cost(bg, data[p * 3], data[p * 3 + 1], data[p * 3 + 2]) - cost(fg, data[p * 3], data[p * 3 + 1], data[p * 3 + 2]) + lean(box, p % w, (p / w) | 0, LEAN) : -SURE;
    item = minCut(w, h, pull, base.slice());
  }
  return { item, fg, bg };
}

// Redraws the edge on the larger copy: only a thin band along the outline is decided again.
export function sharpenEdge(img: Pixels, coarse: Float32Array, models: { fg: Clouds; bg: Clouds }): Uint8Array {
  const { data, w, h } = img, n = w * h;
  const fixed = new Uint8Array(n), pull = new Float64Array(n);
  for (let p = 0; p < n; p++) {
    const x = p % w, y = (p / w) | 0, edge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
    if (edge || coarse[p] < 0.04) { fixed[p] = 1; pull[p] = -SURE; }
    else if (coarse[p] > 0.96) { fixed[p] = 1; pull[p] = SURE; }
    else pull[p] = cost(models.bg, data[p * 3], data[p * 3 + 1], data[p * 3 + 2]) - cost(models.fg, data[p * 3], data[p * 3 + 1], data[p * 3 + 2]);
  }
  return minCut(w, h, pull, links(img, fixed));
}

// ---------- Tidying the mask ----------
// Two running-average passes: a soft edge from a hard one.
export function soften(f: Float32Array, w: number, h: number, r: number): Float32Array {
  let a = f;
  for (let pass = 0; pass < 2; pass++) for (const across of [true, false]) {
    const out = new Float32Array(w * h), lines = across ? h : w, len = across ? w : h;
    for (let i = 0; i < lines; i++) {
      const at = across ? (j: number) => i * w + j : (j: number) => j * w + i;
      let s = 0;
      for (let j = -r; j <= r; j++) s += a[at(Math.min(len - 1, Math.max(0, j)))];
      for (let j = 0; j < len; j++) {
        out[at(j)] = s / (2 * r + 1);
        s += a[at(Math.min(len - 1, j + r + 1))] - a[at(Math.max(0, j - r))];
      }
    }
    a = out;
  }
  return a;
}

// Grows (or shrinks, with grow = false) a mask by a round brush.
export function spread(m: Uint8Array, w: number, h: number, r: number, grow = true): Uint8Array {
  const far = r * r, want = grow ? 1 : 0;
  // Exact distances, one axis at a time.
  const up = new Float64Array(w * h).fill(1e9);
  for (let x = 0; x < w; x++) {
    let last = -1e6;
    for (let y = 0; y < h; y++) { if (m[y * w + x] === want) last = y; up[y * w + x] = y - last; }
    last = 1e6;
    for (let y = h - 1; y >= 0; y--) { if (m[y * w + x] === want) last = y; up[y * w + x] = Math.min(up[y * w + x], last - y); }
  }
  const out = new Uint8Array(w * h), R = Math.ceil(r);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let hit = false;
    for (let d = -R; d <= R && !hit; d++) { const X = x + d; if (X >= 0 && X < w) hit = up[y * w + X] ** 2 + d * d <= far; }
    out[y * w + x] = hit ? want : 1 - want;
  }
  return out;
}

// Labels the connected pieces of one value and measures them.
export function pieces(m: Uint8Array, w: number, h: number, value: number) {
  const label = new Int32Array(w * h).fill(-1), size: number[] = [], open: boolean[] = [];
  for (let s = 0; s < w * h; s++) {
    if (m[s] !== value || label[s] >= 0) continue;
    const id = size.length, stack = [s];
    let n = 0, edge = false;
    label[s] = id;
    while (stack.length) {
      const p = stack.pop()!, x = p % w, y = (p / w) | 0;
      n++;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
        if (q >= 0 && m[q] === value && label[q] < 0) { label[q] = id; stack.push(q); }
      }
    }
    size.push(n); open.push(edge);
  }
  return { label, size, open };
}

// Drops things that only touch the item by a thin neck, small loose bits, and small holes.
export function tidy(m: Uint8Array, w: number, h: number): Uint8Array {
  const r = Math.max(w, h) / 96;
  const cores = spread(m, w, h, r, false), c = pieces(cores, w, h, 1);
  if (!c.size.length) return m;
  const big = Math.max(...c.size);
  const keep = cores.map((v, p) => (v && c.size[c.label[p]] >= big * 0.2 ? 1 : 0));
  const grown = spread(keep, w, h, r * 1.7);
  const out = m.map((v, p) => (v && grown[p] ? 1 : 0));
  const whole = pieces(out, w, h, 1), most = Math.max(...whole.size);
  for (let p = 0; p < out.length; p++) if (out[p] && whole.size[whole.label[p]] < most * 0.1) out[p] = 0;
  const holes = pieces(out, w, h, 0);
  for (let p = 0; p < out.length; p++) if (!out[p] && !holes.open[holes.label[p]] && holes.size[holes.label[p]] < most * 0.06) out[p] = 1;
  return out;
}
