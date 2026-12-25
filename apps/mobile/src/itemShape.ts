import * as THREE from 'three';
import { unzlibSync } from 'three/examples/jsm/libs/fflate.module.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Gives an item a body. Its picture is a cut-out of her own photo: the outline of that picture is given depth and
// rounded edges, and the picture is wrapped round it. So it stands in the house like the furniture does, turned the
// same way, in the same light, with a shadow, instead of being a flat picture that always faces you.

// ---------- Reading the picture ----------
// Only its see-through part is needed. Read by hand, because a phone has no canvas to read a picture with.
export interface Alpha { w: number; h: number; a: Uint8Array }
export function readAlpha(file: Uint8Array): Alpha {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (file.length < 33 || view.getUint32(0) !== 0x89504e47) throw new Error('not a PNG');
  const w = view.getUint32(16), h = view.getUint32(20), bits = file[24], kind = file[25];
  if (file[28] || (bits !== 8 && kind !== 3) || bits > 8 || !w || !h || w * h > 4e6) throw new Error('a PNG of another sort');
  let clear: Uint8Array | null = null;
  const parts: Uint8Array[] = [];
  for (let at = 8; at + 12 <= file.length;) {
    const size = view.getUint32(at), name = String.fromCharCode(...file.subarray(at + 4, at + 8)), body = file.subarray(at + 8, at + 8 + size);
    if (name === 'IDAT') parts.push(body); else if (name === 'tRNS') clear = body; else if (name === 'IEND') break;
    at += size + 12;
  }
  const packed = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => { packed.set(p, at); return at + p.length; }, 0);
  const raw = unzlibSync(packed), each = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[kind];
  const row = Math.ceil((w * each * bits) / 8), step = Math.max(1, (each * bits) >> 3), a = new Uint8Array(w * h);
  if (!each || raw.length < (row + 1) * h) throw new Error('a broken PNG');
  let above = new Uint8Array(row);
  for (let y = 0; y < h; y++) {
    const how = raw[y * (row + 1)], line = raw.subarray(y * (row + 1) + 1, (y + 1) * (row + 1));
    for (let i = 0; i < row && how; i++) {
      const left = i >= step ? line[i - step] : 0, up = above[i], corner = i >= step ? above[i - step] : 0;
      let guess = how === 1 ? left : how === 2 ? up : (left + up) >> 1;
      if (how === 4) { const p = left + up - corner, l = Math.abs(p - left), u = Math.abs(p - up), c = Math.abs(p - corner); guess = l <= u && l <= c ? left : u <= c ? up : corner; }
      line[i] = (line[i] + guess) & 255;
    }
    for (let x = 0; x < w; x++) {
      if (kind === 3) { const n = bits === 8 ? line[x] : (line[(x * bits) >> 3] >> (8 - bits - ((x * bits) & 7))) & ((1 << bits) - 1); a[y * w + x] = clear && n < clear.length ? clear[n] : 255; }
      else a[y * w + x] = kind === 6 ? line[x * 4 + 3] : kind === 4 ? line[x * 2 + 1] : 255;
    }
    above = line;
  }
  return { w, h, a };
}

// ---------- Its outline ----------
type P = [number, number];
// Points run from 0 to 1, y down. radius: half its widest part, in picture widths. angled: the photo was not taken from the front.
export interface Outline { shapes: { edge: P[]; holes: P[][] }[]; radius: number; angled: boolean; inward: (x: number, y: number) => P }
const FINE = 120; // the outline is followed on a copy about this many dots long
const areaOf = (loop: P[]) => loop.reduce((n, [x, y], i) => { const [u, v] = loop[(i + 1) % loop.length]; return n + x * v - u * y; }, 0) / 2;
const holds = (loop: P[], [x, y]: P) => loop.reduce((on, [ax, ay], i) => { const [bx, by] = loop[(i + 1) % loop.length]; return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !on : on; }, false);

export function traceOutline({ w, h, a }: Alpha): Outline {
  const k = Math.min(1, FINE / Math.max(w, h)), W = Math.max(4, Math.round(w * k)) + 4, H = Math.max(4, Math.round(h * k)) + 4; // two empty dots all round
  let grid = new Float32Array(W * H);
  const count = new Float32Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const g = (2 + Math.min(H - 5, Math.floor(((y + 0.5) * (H - 4)) / h))) * W + 2 + Math.min(W - 5, Math.floor(((x + 0.5) * (W - 4)) / w));
    grid[g] += a[y * w + x] / 255; count[g]++;
  }
  for (let g = 0; g < grid.length; g++) if (count[g]) grid[g] /= count[g];
  const blur = (from: Float32Array) => {
    const to = new Float32Array(from.length);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const g = y * W + x; to[g] = (from[g] * 4 + (from[g - 1] + from[g + 1] + from[g - W] + from[g + W]) * 2 + from[g - W - 1] + from[g - W + 1] + from[g + W - 1] + from[g + W + 1]) / 16; }
    return to;
  };
  grid = blur(grid);

  // Marching squares: walk round the edge, dot by dot.
  const next = new Map<number, number>(), points = new Map<number, P>();
  const cut = (g: number, down: boolean): number => { // where the edge crosses the side from g to its right-hand or lower neighbour
    const key = g * 2 + (down ? 1 : 0), to = g + (down ? W : 1);
    if (!points.has(key)) { const t = (0.5 - grid[g]) / (grid[to] - grid[g]), x = g % W, y = Math.floor(g / W); points.set(key, down ? [x, y + t] : [x + t, y]); }
    return key;
  };
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const g = y * W + x, on = [g, g + 1, g + W + 1, g + W].map((c) => grid[c] >= 0.5), code = on.reduce((n, v, i) => n + (v ? 1 << i : 0), 0);
    if (!code || code === 15) continue;
    const top = () => cut(g, false), right = () => cut(g + 1, true), bottom = () => cut(g + W, false), left = () => cut(g, true);
    const go = (from: number, to: number) => next.set(from, to); // the item is always on the same hand
    if (code === 1) go(left(), top()); else if (code === 2) go(top(), right()); else if (code === 3) go(left(), right()); else if (code === 4) go(right(), bottom());
    else if (code === 5) { go(left(), top()); go(right(), bottom()); } else if (code === 6) go(top(), bottom()); else if (code === 7) go(left(), bottom()); else if (code === 8) go(bottom(), left());
    else if (code === 9) go(bottom(), top()); else if (code === 10) { go(top(), right()); go(bottom(), left()); } else if (code === 11) go(bottom(), right()); else if (code === 12) go(right(), left());
    else if (code === 13) go(right(), top()); else go(top(), left());
  }
  const loops: P[][] = [];
  while (next.size) {
    const loop: P[] = [], start = next.keys().next().value!;
    for (let at: number | undefined = start; at !== undefined && next.has(at);) { loop.push(points.get(at)!); const to: number = next.get(at)!; next.delete(at); at = to; }
    if (loop.length > 5) loops.push(simpler(rounder(loop)));
  }
  const whole = Math.max(...loops.map((l) => Math.abs(areaOf(l))), 0);
  const kept = loops.filter((l) => l.length > 2 && Math.abs(areaOf(l)) > Math.max(6, whole * 0.004));
  const way = Math.sign(areaOf(kept.reduce((m, l) => (Math.abs(areaOf(l)) > Math.abs(areaOf(m)) ? l : m), kept[0] ?? []))); // the largest loop is an outer edge
  const unit = ([x, y]: P): P => [(x + 0.5 - 2) / (W - 4), (y + 0.5 - 2) / (H - 4)];
  const shapes = kept.filter((l) => Math.sign(areaOf(l)) === way).map((edge) => ({ edge, holes: [] as P[][] }));
  for (const hole of kept.filter((l) => Math.sign(areaOf(l)) !== way)) shapes.filter((s) => holds(s.edge, hole[0])).sort((a, b) => Math.abs(areaOf(a.edge)) - Math.abs(areaOf(b.edge)))[0]?.holes.push(hole);

  // How far each dot is from the edge: tells how thick the item can be, and which way is inwards.
  const deep = Float32Array.from(grid, (v) => (v >= 0.5 ? 1e6 : 0));
  const near = (g: number, o: number, d: number) => { if (deep[g + o] + d < deep[g]) deep[g] = deep[g + o] + d; };
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const g = y * W + x; near(g, -1, 1); near(g, -W, 1); near(g, -W - 1, 1.414); near(g, -W + 1, 1.414); }
  for (let y = H - 2; y > 0; y--) for (let x = W - 2; x > 0; x--) { const g = y * W + x; near(g, 1, 1); near(g, W, 1); near(g, W + 1, 1.414); near(g, W - 1, 1.414); }
  const slope = blur(blur(deep));
  // An item seen from the front stands on its base. A desk or a box seen from a corner has one foot lowest, and would tip over.
  const edges = shapes.flatMap((s) => s.edge), low = Math.max(...edges.map((p) => p[1])), high = Math.min(...edges.map((p) => p[1]));
  const feet = edges.filter((p) => p[1] > low - (low - high) * 0.07).map((p) => p[0]), [from, to] = [Math.min(...feet), Math.max(...feet)];
  let all = 0, across = 0;
  for (let g = 0; g < grid.length; g++) { all += grid[g]; across += grid[g] * (g % W); }
  const lean = (W - 4) * 0.03, angled = to - from < (W - 4) * 0.15 || across / all < from - lean || across / all > to + lean;
  return {
    angled,
    shapes: shapes.map((s) => ({ edge: s.edge.map(unit), holes: s.holes.map((l) => l.map(unit)) })),
    radius: Math.max(...deep) / (W - 4),
    inward: (x, y) => {
      const gx = Math.min(W - 2, Math.max(1, Math.round(x * (W - 4) + 1.5))), gy = Math.min(H - 2, Math.max(1, Math.round(y * (H - 4) + 1.5))), g = gy * W + gx;
      const dx = slope[g + 1] - slope[g - 1], dy = slope[g + W] - slope[g - W], far = Math.hypot(dx, dy);
      return far > 1e-3 ? [dx / far, dy / far] : [0, 0];
    },
  };
}
// Small steps left by the dots are smoothed away.
function rounder(loop: P[]): P[] {
  let at = loop;
  for (const pull of [0.5, -0.52, 0.5, -0.52, 0.5]) at = at.map(([x, y], i) => { const [ax, ay] = at[(i + at.length - 1) % at.length], [bx, by] = at[(i + 1) % at.length]; return [x + ((ax + bx) / 2 - x) * pull, y + ((ay + by) / 2 - y) * pull]; });
  return at;
}
// Points on a straight stretch are left out.
function simpler(loop: P[], slack = 0.28): P[] {
  const keep = (from: number, to: number): P[] => {
    const [ax, ay] = loop[from], [bx, by] = loop[to % loop.length], long = Math.hypot(bx - ax, by - ay) || 1;
    let far = slack, at = -1;
    for (let i = from + 1; i < to; i++) { const [x, y] = loop[i], off = long > 1e-6 ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / long : Math.hypot(x - ax, y - ay); if (off > far) { far = off; at = i; } }
    return at < 0 ? [loop[from]] : [...keep(from, at), ...keep(at, to)];
  };
  const half = Math.floor(loop.length / 2);
  return [...keep(0, half), ...keep(half, loop.length)];
}

// ---------- Its body ----------
const LINE = 0.011, INK = 5; // the dark line round it; the line already in the picture, in picture dots
export interface Body { body: THREE.BufferGeometry; line: THREE.BufferGeometry; depth: number }
// Standing at 0, seen from the front (towards +z), w wide and tall high.
export function giveBody(outline: Outline, w: number, tall: number, most: number, dots: number): Body {
  const depth = Math.max(0.03, Math.min(most, Math.min(w, tall) * 0.42, outline.radius * w * 1.5)), round = Math.min(0.02, depth * 0.3, outline.radius * w * 0.35);
  const shapes = outline.shapes.map(({ edge, holes }) => {
    const put = ([x, y]: P) => new THREE.Vector2((x - 0.5) * w, (1 - y) * tall), shape = new THREE.Shape(edge.map(put));
    shape.holes = holes.map((l) => new THREE.Path(l.map(put)));
    return shape;
  });
  const cut = (out: number, r: number, steps: number) => new THREE.ExtrudeGeometry(shapes, { depth: depth - round * 2, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelOffset: out - r, bevelSegments: steps, curveSegments: 1 });
  const flat = cut(0, round, 3), at = flat.attributes.position, uv = flat.attributes.uv, ink = (INK / dots) * w, side = new Float32Array(at.count);
  for (let i = 0; i < at.count; i++) {
    const u = at.getX(i) / w + 0.5, v = 1 - at.getY(i) / tall, z = at.getZ(i), over = Math.max(0, -z, z - (depth - round * 2));
    side[i] = Math.sqrt(Math.max(0, 1 - (over / round) ** 2)); // 0 on the front and back, 1 on the sides
    const shift = ink * 1.8 * side[i]; // the sides take the colour just inside the line, not the line
    const [dx, dy] = shift > 1e-5 ? outline.inward(u, v) : [0, 0];
    uv.setXY(i, u + (dx * shift) / w, 1 - v - (dy * shift) / tall);
  }
  flat.setAttribute('side', new THREE.BufferAttribute(side, 1));
  const body = toCreasedNormals(flat, 0.8), line = cut(LINE, round + LINE, 2);
  for (const g of [body, line]) g.translate(0, 0, -(depth - round * 2) / 2);
  line.deleteAttribute('uv');
  return { body, line, depth };
}

const outlines = new Map<string, Promise<Outline>>();
export function loadOutline(uri: string): Promise<Outline> {
  const old = outlines.get(uri);
  if (old) return old;
  const next = fetch(uri).then((r) => { if (!r.ok) throw new Error('no picture'); return r.arrayBuffer(); }).then((b) => {
    const outline = traceOutline(readAlpha(new Uint8Array(b)));
    if (!outline.shapes.length) throw new Error('an empty picture');
    return outline;
  });
  outlines.set(uri, next);
  next.catch(() => outlines.delete(uri));
  return next;
}
