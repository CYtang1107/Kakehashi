import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { PieceKind } from '@kakehashi/shared';

// Cartoon furniture, drawn from simple rounded blocks with a dark line round each, like the item pictures.
// Seen from the front: x to the right, y up from the floor, z towards you. Lengths are in blocks.
type Shape = 'box' | 'tube' | 'ball';
interface Part { shape: Shape; x: number; y: number; z: number; w: number; h: number; d: number; color: string; r: number }
const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: string, r = 0.014): Part => ({ shape: 'box', x, y, z, w, h, d, color, r });
const tube = (x: number, y: number, z: number, w: number, h: number, color: string): Part => ({ shape: 'tube', x, y, z, w, h, d: w, color, r: 0 });
const ball = (x: number, y: number, z: number, w: number, color: string, h = w): Part => ({ shape: 'ball', x, y, z, w, h, d: w, color, r: 0 });

const OAK = '#C98F5C', OAK_TOP = '#DDA873', OAK_DARK = '#8C5B38', KIRI = '#A8683F', KIRI_FRONT = '#C07E50', IRON = '#3F342E', WHITE = '#F6F1E7', STEEL = '#B9C3C6';
const sides = (at: number) => [-at, at];

// A drawer front with its handle; a drawer with something in it is pulled out so you can see inside.
function drawer(x: number, y: number, z: number, w: number, h: number, front: string, handle: string, out = 0): Part[] {
  const f = z + out;
  return [
    ...(out ? [
      box(x, y, z - 0.002, w - 0.02, h, 0.02, '#4B3123', 0.004), // the dark inside
      box(x, y, z + out / 2, w - 0.05, 0.02, out, '#E6C79C', 0.004),
      ...sides(w / 2 - 0.03).map((s) => box(x + s, y, z + out / 2, 0.02, h * 0.72, out, '#D9B486', 0.004)),
    ] : []),
    box(x, y, f, w, h, 0.03, front, 0.012),
    box(x, y + h * 0.5, f + 0.025, Math.min(0.13, w * 0.4), 0.025, 0.025, handle, 0.008),
  ];
}

const BUILD: Record<PieceKind, (open: boolean[]) => Part[]> = {
  shelf: () => [
    ...sides(0.63).map((x) => box(x, 0, 0, 0.045, 1.1, 0.36, OAK)),
    box(0, 0, -0.165, 1.24, 1.08, 0.025, '#A9724A', 0.004),
    ...[0.03, 0.555].map((y) => box(0, y, 0, 1.24, 0.045, 0.34, OAK_TOP)),
    box(0, 1.075, 0, 1.34, 0.05, 0.38, OAK_TOP),
    // A few books, bottom right.
    ...([[0.28, 0.3, '#7C93A8'], [0.345, 0.25, '#B5654A'], [0.405, 0.33, '#E3C98B'], [0.47, 0.28, '#5E7F68'], [0.535, 0.31, '#7A4A6E']] as const).map(([x, h, c]) => box(x, 0.075, -0.01, 0.055, h, 0.22, c, 0.008)),
  ],
  chest: (open) => [
    box(0, 0, 0, 0.88, 0.06, 0.36, IRON, 0.008),
    box(0, 0.05, 0, 0.92, 0.58, 0.4, KIRI),
    box(0, 0.615, 0, 0.98, 0.05, 0.44, '#B9774A'),
    ...drawer(0, 0.07, 0.2, 0.84, 0.15, KIRI_FRONT, IRON), ...drawer(0, 0.24, 0.2, 0.84, 0.15, KIRI_FRONT, IRON),
    ...drawer(-0.215, 0.41, 0.2, 0.41, 0.18, KIRI_FRONT, IRON, open[0] ? 0.27 : 0), ...drawer(0.215, 0.41, 0.2, 0.41, 0.18, KIRI_FRONT, IRON, open[1] ? 0.27 : 0),
  ],
  wardrobe: () => [
    box(0, 0.02, -0.23, 1.28, 1.2, 0.03, '#7B4E32', 0.004),
    ...sides(0.65).map((x) => box(x, 0, 0, 0.05, 1.24, 0.5, OAK_DARK)),
    box(0.15, 0.06, 0, 0.035, 1.16, 0.46, OAK_DARK),
    box(0, 0.02, 0, 1.28, 0.07, 0.48, '#A06B44'), box(0.4, 0.64, 0, 0.47, 0.04, 0.44, '#A06B44'),
    box(0, 1.22, 0, 1.4, 0.06, 0.54, '#A06B44'),
    box(-0.26, 1.14, 0.06, 0.76, 0.03, 0.03, '#D8B65C', 0.012),
  ],
  tvstand: () => [
    ...sides(0.66).flatMap((x) => sides(0.14).map((z) => box(x, 0, z, 0.06, 0.1, 0.06, OAK_DARK))),
    box(0, 0.08, 0, 1.44, 0.2, 0.38, OAK), box(0, 0.27, 0, 1.52, 0.05, 0.43, OAK_TOP),
    ...[-0.48, 0, 0.48].flatMap((x) => [box(x, 0.105, 0.19, 0.44, 0.145, 0.025, '#D69C67'), box(x, 0.17, 0.21, 0.08, 0.02, 0.02, OAK_DARK, 0.006)]),
  ],
  table: () => [
    box(0, -0.005, 0, 1.85, 0.018, 1.62, '#B9C7A4', 0.008), box(0, 0, 0, 1.68, 0.018, 1.45, '#D3DCC2', 0.008),
    ...sides(0.58).map((z) => box(0, 0.012, z, 0.44, 0.075, 0.38, z > 0 ? '#C4735A' : '#6F87A3', 0.035)),
    ...sides(0.48).flatMap((x) => sides(0.28).map((z) => box(x, 0, z, 0.075, 0.27, 0.075, OAK_DARK))),
    box(0, 0.245, 0, 1.15, 0.055, 0.75, '#B0764A', 0.025),
  ],
  counter: () => [
    box(0, 0, 0, 1.32, 0.06, 0.38, '#8C8478', 0.006), box(0, 0.05, 0, 1.35, 0.44, 0.43, WHITE),
    ...[-0.45, 0, 0.45].flatMap((x) => [box(x, 0.09, 0.215, 0.41, 0.35, 0.02, '#E4EBE4'), box(x + 0.13, 0.36, 0.235, 0.09, 0.02, 0.02, '#8A9A93', 0.006)]),
    box(0, 0.48, 0, 1.38, 0.05, 0.48, STEEL),
    box(0.06, 0.521, 0.03, 0.38, 0.012, 0.28, '#7F8E93', 0.004), box(0.06, 0.53, -0.18, 0.03, 0.15, 0.03, '#DDE4E5', 0.01), box(0.06, 0.665, -0.13, 0.03, 0.03, 0.13, '#DDE4E5', 0.01),
    box(0.48, 0.521, 0, 0.36, 0.025, 0.36, '#4A4A4C'), ...sides(0.085).map((x) => tube(0.48 + x, 0.545, 0.02, 0.13, 0.02, '#26262A')),
  ],
  fridge: () => [
    box(0, 0, 0, 0.42, 0.04, 0.4, '#6E7A78', 0.006), box(0, 0.03, -0.02, 0.46, 0.95, 0.42, '#D8E6E4', 0.03),
    box(0, 0.05, 0.205, 0.45, 0.56, 0.035, '#E8F1EF', 0.014), box(0, 0.625, 0.205, 0.45, 0.34, 0.035, '#E8F1EF', 0.014),
    box(-0.17, 0.42, 0.235, 0.025, 0.15, 0.025, '#8A9A99', 0.008), box(-0.17, 0.66, 0.235, 0.025, 0.12, 0.025, '#8A9A99', 0.008),
  ],
  diner: () => [
    ...sides(0.31).flatMap((x) => sides(0.2).map((z) => box(x, 0, z, 0.055, 0.4, 0.055, OAK))),
    box(0, 0.385, 0, 0.76, 0.055, 0.55, '#E9C594', 0.025),
  ],
  nightstand: (open) => [
    ...sides(0.18).flatMap((x) => sides(0.14).map((z) => box(x, 0, z, 0.045, 0.08, 0.045, OAK_DARK))),
    box(0, 0.06, 0, 0.43, 0.32, 0.37, OAK), box(0, 0.37, 0, 0.48, 0.05, 0.42, OAK_TOP),
    ...drawer(0, 0.19, 0.185, 0.37, 0.16, '#D69C67', OAK_DARK, open[0] ? 0.27 : 0), box(0, 0.085, 0.185, 0.37, 0.085, 0.02, '#D69C67'),
  ],
  rack: () => [
    ...sides(0.58).flatMap((x) => sides(0.165).map((z) => box(x, 0, z, 0.04, 1.12, 0.04, '#7E8B90', 0.008))),
    ...[0.05, 0.58, 1.08].map((y) => box(0, y, 0, 1.18, 0.035, 0.37, STEEL, 0.008)),
  ],
  bed: () => [
    box(0, 0.02, 0, 1.76, 0.15, 0.96, OAK), box(0.02, 0.16, 0, 1.7, 0.14, 0.92, WHITE, 0.05),
    box(-0.88, 0, 0, 0.06, 0.5, 1, OAK_DARK, 0.02), box(-0.64, 0.28, 0, 0.32, 0.09, 0.6, '#FFFFFF', 0.04),
    box(0.27, 0.165, 0, 1.24, 0.165, 0.97, '#8FAFC4', 0.05), box(-0.31, 0.3, 0, 0.16, 0.045, 0.975, '#E9F0F2', 0.02),
  ],
  tub: () => [
    box(0, 0, 0, 1.4, 0.36, 0.62, '#FFFFFF', 0.06), box(0, 0.345, 0, 1.22, 0.02, 0.45, '#9FD2DF', 0.008),
    tube(-0.5, 0, 0.52, 0.22, 0.14, '#E3B778'), tube(-0.5, 0.13, 0.52, 0.18, 0.015, '#A9D8E4'),
  ],
  plant: () => [
    tube(0, 0, 0, 0.24, 0.2, '#C9785A'), tube(0, 0.19, 0, 0.2, 0.015, '#6B4A35'),
    ball(0, 0.2, 0, 0.3, '#5F8F5A'), ball(-0.09, 0.31, 0.03, 0.2, '#78A86C'), ball(0.08, 0.35, -0.02, 0.19, '#6D9C62'),
  ],
  boxes: () => [
    box(0, 0, 0, 0.46, 0.3, 0.38, '#CFA06E', 0.01), box(0, 0.292, 0, 0.09, 0.012, 0.385, '#EBD3AC', 0.003),
    box(0.03, 0.3, -0.01, 0.34, 0.24, 0.3, '#DBAE7C', 0.01), box(0.03, 0.532, -0.01, 0.07, 0.012, 0.305, '#F0DDBB', 0.003),
  ],
};

const LINE = 0.011; // how thick the dark line is
interface Drawn { body: THREE.BufferGeometry; line: THREE.BufferGeometry }
const cache = new Map<string, Drawn>();

// One shape for the piece and a slightly larger one behind it for the line, so each piece is quick to draw.
export function drawPiece(kind: PieceKind, open: boolean[]): Drawn {
  const key = `${kind} ${open.map(Number).join('')}`, old = cache.get(key);
  if (old) return old;
  const at: number[] = [], out: number[] = [], normals: number[] = [], paint: number[] = [];
  for (const p of BUILD[kind](open)) {
    const g0 = p.shape === 'tube' ? new THREE.CylinderGeometry(p.w / 2, p.w / 2, p.h, 20) : p.shape === 'ball' ? new THREE.SphereGeometry(0.5, 16, 12).scale(p.w, p.h, p.d)
      : new RoundedBoxGeometry(p.w, p.h, p.d, 1, Math.min(p.r, p.w / 2.01, p.h / 2.01, p.d / 2.01));
    const g = g0.index ? g0.toNonIndexed() : g0, pos = g.attributes.position, nor = g.attributes.normal, c = new THREE.Color(p.color);
    for (let i = 0; i < pos.count; i++) {
      const v = [pos.getX(i) + p.x, pos.getY(i) + p.y + p.h / 2, pos.getZ(i) + p.z], n = [nor.getX(i), nor.getY(i), nor.getZ(i)];
      at.push(...v); normals.push(...n); paint.push(c.r, c.g, c.b);
      out.push(v[0] + n[0] * LINE, v[1] + n[1] * LINE, v[2] + n[2] * LINE);
    }
    g.dispose(); g0.dispose();
  }
  const make = (points: number[], more: Record<string, number[]>) => {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    for (const [name, values] of Object.entries(more)) g.setAttribute(name, new THREE.Float32BufferAttribute(values, 3));
    return g;
  };
  const drawn = { body: make(at, { normal: normals, color: paint }), line: make(out, {}) };
  cache.set(key, drawn);
  return drawn;
}
