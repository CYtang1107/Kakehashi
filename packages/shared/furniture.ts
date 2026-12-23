import type { Item, ItemSize, Room } from './index';

// Furniture: where things are really kept. Each piece has places on it or in it, and each place takes items up to
// a size. Lengths are in blocks (40 floor-plan units); a tatami room is a little over 3 blocks wide.
export const BLOCK = 40;
export type PieceKind = 'shelf' | 'chest' | 'wardrobe' | 'tvstand' | 'table' | 'counter' | 'fridge' | 'diner' | 'nightstand' | 'rack' | 'bed' | 'tub' | 'plant' | 'boxes';
export type KeptHow = 'on' | 'in' | 'drawer';
// Seen from the front of the piece: u is to the right of its middle, v towards you, h above the floor.
export interface Slot { u: number; v: number; h: number; how: KeptHow; fits: ItemSize }
export type Turn = 0 | 1 | 2 | 3;
// open: floor kept clear of walls at its sides, front and back, for its rug and cushions or for pulling out a drawer.
export interface PieceType { name: string; nameJa: string; w: number; d: number; h: number; open?: [sides: number, front: number, back: number]; slots: Slot[] }
export interface Piece {
  id: string;
  roomId: string;
  kind: PieceKind;
  x: number; // its middle on the floor plan
  y: number;
  turn?: Turn; // quarter turns: its front faces down the plan (0), right (1), up (2) or left (3)
  name?: string; // what the family calls it, such as "Father's bookshelf"
}
export interface KeptAt { piece: string; slot: number }

const row = (us: number[], v: number, h: number, how: KeptHow, fits: ItemSize): Slot[] => us.map((u) => ({ u, v, h, how, fits }));
export const PIECES: Record<PieceKind, PieceType> = {
  shelf: { name: 'shelf', nameJa: '棚', w: 1.3, d: 0.36, h: 1.12, slots: [...row([-0.42, 0, 0.42], 0.13, 0.6, 'on', 'small'), ...row([-0.42, 0], 0.13, 0.07, 'on', 'small'), ...row([-0.32, 0.32], 0.02, 1.12, 'on', 'medium')] },
  chest: { name: 'chest', nameJa: 'たんす', w: 0.96, d: 0.42, h: 0.66, open: [0, 0.32, 0], slots: [...row([-0.23, 0.23], 0.34, 0.44, 'drawer', 'small'), ...row([-0.24, 0.24], 0.02, 0.66, 'on', 'medium')] },
  wardrobe: { name: 'wardrobe', nameJa: '洋服だんす', w: 1.35, d: 0.5, h: 1.28, slots: [...row([-0.26], 0.19, 0.1, 'in', 'large'), ...row([0.4], 0.19, 0.69, 'in', 'small'), ...row([0.4], 0.19, 0.1, 'in', 'small')] },
  tvstand: { name: 'TV stand', nameJa: 'テレビ台', w: 1.5, d: 0.42, h: 0.32, slots: [...row([0], 0.02, 0.32, 'on', 'medium'), ...row([-0.55, 0.55], 0.04, 0.32, 'on', 'small')] },
  table: { name: 'low table', nameJa: '座卓', w: 1.15, d: 0.75, h: 0.3, open: [0.36, 0.45, 0.45], slots: row([-0.28, 0.28], 0.05, 0.3, 'on', 'medium') },
  counter: { name: 'kitchen counter', nameJa: '調理台', w: 1.35, d: 0.46, h: 0.54, slots: row([-0.42], 0.04, 0.54, 'on', 'medium') },
  fridge: { name: 'fridge', nameJa: '冷蔵庫', w: 0.46, d: 0.46, h: 0.98, slots: row([0], 0.02, 0.98, 'on', 'medium') },
  diner: { name: 'kitchen table', nameJa: '食卓', w: 0.76, d: 0.55, h: 0.44, slots: [...row([-0.15], 0.04, 0.44, 'on', 'medium'), ...row([0.24], 0.06, 0.44, 'on', 'small')] },
  nightstand: { name: 'bedside table', nameJa: '枕元の台', w: 0.46, d: 0.4, h: 0.42, open: [0, 0.3, 0], slots: [...row([0], 0.33, 0.22, 'drawer', 'small'), ...row([0], 0.02, 0.42, 'on', 'small')] },
  rack: { name: 'storage rack', nameJa: '収納ラック', w: 1.2, d: 0.38, h: 1.12, slots: [...row([-0.38, 0, 0.38], 0.14, 0.62, 'on', 'small'), ...row([-0.38, 0, 0.38], 0.14, 0.09, 'on', 'small'), ...row([-0.3, 0.3], 0.02, 1.12, 'on', 'medium')] },
  // Only to make the rooms easy to recognise; nothing is kept on these.
  bed: { name: 'bed', nameJa: 'ベッド', w: 1.8, d: 1, h: 0.5, slots: [] },
  tub: { name: 'bath tub', nameJa: '浴槽', w: 1.4, d: 0.62, h: 0.36, open: [0, 0.34, 0], slots: [] },
  plant: { name: 'plant', nameJa: '植木', w: 0.3, d: 0.3, h: 0.5, slots: [] },
  boxes: { name: 'boxes', nameJa: '段ボール箱', w: 0.46, d: 0.4, h: 0.54, slots: [] },
};

const SIZE_ORDER: ItemSize[] = ['small', 'medium', 'large'];
export const fitsSlot = (slot: Slot, size: ItemSize) => SIZE_ORDER.indexOf(size) <= SIZE_ORDER.indexOf(slot.fits);

// Where a place is on the floor plan, and how high.
export function slotPlace(piece: Piece, slot: number): { x: number; y: number; h: number } {
  const s = PIECES[piece.kind].slots[slot], [across, down] = [[s.u, s.v], [s.v, -s.u], [-s.u, -s.v], [-s.v, s.u]][piece.turn ?? 0];
  return { x: Math.round(piece.x + across * BLOCK), y: Math.round(piece.y + down * BLOCK), h: s.h };
}

type Kept = Pick<Item, 'id' | 'kept'>;
// An item that has left keeps its place too: its outline stays there.
export const slotTaken = (items: Kept[], piece: string, slot: number, except?: string) =>
  items.some((i) => i.id !== except && i.kept?.piece === piece && i.kept.slot === slot);
export function freeSlots(piece: Piece, size: ItemSize, items: Kept[], except?: string): number[] {
  return PIECES[piece.kind].slots.flatMap((s, n) => (fitsSlot(s, size) && !slotTaken(items, piece.id, n, except) ? [n] : []));
}
export function keptIn(pieces: Piece[] | undefined, item: Pick<Item, 'kept'>): { piece: Piece; slot: Slot } | undefined {
  const piece = pieces?.find((p) => p.id === item.kept?.piece), slot = piece && PIECES[piece.kind].slots[item.kept!.slot];
  return piece && slot ? { piece, slot } : undefined;
}

// The floor a piece covers.
export interface Area { x: number; y: number; w: number; h: number }
export function areaOf(piece: Pick<Piece, 'kind' | 'x' | 'y' | 'turn'>): Area {
  const t = PIECES[piece.kind], [w, h] = ((piece.turn ?? 0) % 2 ? [t.d, t.w] : [t.w, t.d]).map((v) => v * BLOCK);
  return { x: piece.x - w / 2, y: piece.y - h / 2, w, h };
}
const covers = (a: Area, x: number, y: number, by: number) => x > a.x - by && x < a.x + a.w + by && y > a.y - by && y < a.y + a.h + by;
const CLEAR = 8; // an item on the floor stands this far from furniture

// Keeps an item on the floor inside its room, clear of the walls and of the furniture.
export function insideRoom(room: Room, x: number, y: number, pieces: Piece[] = []): { x: number; y: number } {
  const keep = (v: number, from: number, size: number) => Math.round(Math.min(from + size - 10, Math.max(from + 10, v)));
  const at = { x: keep(x, room.x, room.w), y: keep(y, room.y, room.h) };
  const areas = pieces.filter((p) => p.roomId === room.id).map(areaOf);
  const blocked = (p: { x: number; y: number }) => areas.some((a) => covers(a, p.x, p.y, CLEAR - 0.5));
  if (!blocked(at)) return at;
  const beside = areas.filter((a) => covers(a, at.x, at.y, CLEAR)).flatMap((a) => [
    { x: a.x - CLEAR, y: at.y }, { x: a.x + a.w + CLEAR, y: at.y }, { x: at.x, y: a.y - CLEAR }, { x: at.x, y: a.y + a.h + CLEAR },
  ]).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })).filter((p) => p.x === keep(p.x, room.x, room.w) && p.y === keep(p.y, room.y, room.h) && !blocked(p));
  const far = (p: { x: number; y: number }) => Math.hypot(p.x - at.x, p.y - at.y);
  return beside.length ? beside.reduce((a, b) => (far(b) < far(a) ? b : a)) : at;
}

// Where a new marker or item goes in a room: the place on a small grid furthest from the ones already there.
// The grid keeps clear of the walls, the room's name and the furniture.
export function freeSpot(room: Room, taken: { x: number; y: number }[], pieces: Piece[] = []): { x: number; y: number } {
  const along = (from: number, to: number) => {
    const steps = Math.floor((to - from) / 16);
    return Array.from({ length: steps + 1 }, (_, i) => Math.round(from + (steps ? (i * (to - from)) / steps : 0)));
  };
  const all = along(room.y + 26, room.y + room.h - 12).reverse()
    .flatMap((y) => along(room.x + 14, room.x + room.w - 14).map((x) => ({ x, y })));
  const areas = pieces.filter((p) => p.roomId === room.id).map(areaOf);
  const open = all.filter((p) => !areas.some((a) => covers(a, p.x, p.y, CLEAR)));
  const clear = (p: { x: number; y: number }) => Math.min(...taken.map((o) => Math.hypot(o.x - p.x, o.y - p.y)));
  return (open.length ? open : all).reduce((best, p) => (clear(p) > clear(best) ? p : best));
}

// Where an item goes when its furniture is taken away: the open floor nearest to where it was, clear of the others.
export function nearSpot(room: Room, x: number, y: number, taken: { x: number; y: number }[], pieces: Piece[] = []): { x: number; y: number } {
  const areas = pieces.filter((p) => p.roomId === room.id).map(areaOf);
  let best: { x: number; y: number } | undefined, away = Infinity;
  for (let py = room.y + 14; py <= room.y + room.h - 12; py += 4) for (let px = room.x + 14; px <= room.x + room.w - 14; px += 4) {
    const far = Math.hypot(px - x, py - y);
    if (far >= away || areas.some((a) => covers(a, px, py, CLEAR)) || taken.some((o) => Math.hypot(o.x - px, o.y - py) < 18)) continue;
    best = { x: Math.round(px), y: Math.round(py) };
    away = far;
  }
  return best ?? freeSpot(room, taken, pieces);
}

// ---------- Arranging the furniture ----------
// These have a back, so they stand with it against a wall.
const BACKED: PieceKind[] = ['shelf', 'chest', 'wardrobe', 'tvstand', 'counter', 'fridge', 'nightstand', 'rack'];
const WALL_GAP = 2; // half a wall's thickness

// The stairs stay clear, the tub stays in the bath, and nothing is stored in the bath.
export const roomTakes = (room: Room, kind: PieceKind) => (room.id === 'bath' ? ['tub', 'plant', 'boxes'].includes(kind) : room.status !== 'safety' && kind !== 'tub');

const apart = (a: Area, b: Area) => a.x >= b.x + b.w || a.x + a.w <= b.x || a.y >= b.y + b.h || a.y + a.h <= b.y;
function nearestFree(kind: PieceKind, turn: Turn, room: Room, x: number, y: number, full: Area[], along?: 'x' | 'y'): { x: number; y: number } | undefined {
  const { w, h } = areaOf({ kind, turn, x: 0, y: 0 }), [sides, front, back] = (PIECES[kind].open ?? [0, 0, 0]).map((v) => WALL_GAP + v * BLOCK);
  const [top, right, bottom, left] = [[back, sides, front, sides], [sides, front, sides, back], [front, sides, back, sides], [sides, back, sides, front]][turn];
  const [x0, x1, y0, y1] = [Math.ceil(room.x + left + w / 2), Math.floor(room.x + room.w - right - w / 2), Math.ceil(room.y + top + h / 2), Math.floor(room.y + room.h - bottom - h / 2)];
  if (x0 > x1 || y0 > y1) return undefined; // the room is too small for it, this way round
  const free = (cx: number, cy: number) => full.every((a) => apart({ x: cx - w / 2, y: cy - h / 2, w, h }, a));
  const at = { x: Math.round(Math.min(x1, Math.max(x0, x))), y: Math.round(Math.min(y1, Math.max(y0, y))) };
  if (free(at.x, at.y)) return at;
  let best: { x: number; y: number } | undefined, away = Infinity;
  const [fromX, toX, fromY, toY] = [along === 'y' ? at.x : x0, along === 'y' ? at.x : x1, along === 'x' ? at.y : y0, along === 'x' ? at.y : y1];
  for (let cy = fromY; cy <= toY; cy++) for (let cx = fromX; cx <= toX; cx++) {
    const far = Math.hypot(cx - at.x, cy - at.y);
    if (far < away && free(cx, cy)) { best = { x: cx, y: cy }; away = far; }
  }
  return best;
}
const areasIn = (room: Room, pieces: Piece[]) => pieces.filter((p) => p.roomId === room.id).map(areaOf);

// The nearest place to (x, y) where a piece fits: inside the walls, and not on top of another piece.
export const settle = (kind: PieceKind, turn: Turn, room: Room, x: number, y: number, others: Piece[] = []) => nearestFree(kind, turn, room, x, y, areasIn(room, others));

// Put down close to a wall, a piece with a back turns it to that wall and stands against it.
export function byWall(kind: PieceKind, turn: Turn, room: Room, x: number, y: number): { x: number; y: number; turn: Turn } {
  if (!BACKED.includes(kind)) return { x, y, turn };
  const walls: [number, { x: number; y: number; turn: Turn }][] = [
    [y - room.y, { x, y: room.y, turn: 0 }], [x - room.x, { x: room.x, y, turn: 1 }],
    [room.y + room.h - y, { x, y: room.y + room.h, turn: 2 }], [room.x + room.w - x, { x: room.x + room.w, y, turn: 3 }],
  ];
  const [away, at] = walls.reduce((a, b) => (b[0] < a[0] ? b : a));
  return away < (PIECES[kind].d * BLOCK) / 2 + 12 ? at : { x, y, turn };
}

// Where a new piece goes: along a wall if it has a back (the far walls first, where it is easy to see), into a corner
// if it is a plant or boxes (a near one first, so nothing hides it), otherwise in the middle. It keeps off things standing on the floor when it can.
export function firstPlace(kind: PieceKind, room: Room, others: Piece[] = [], floor: { x: number; y: number }[] = []): { x: number; y: number; turn: Turn } | undefined {
  const pieces = areasIn(room, others), things = floor.map((i) => ({ x: i.x - CLEAR, y: i.y - CLEAR, w: CLEAR * 2, h: CLEAR * 2 }));
  const right = room.x + room.w, down = room.y + room.h, mid = { x: room.x + room.w / 2, y: room.y + room.h / 2 };
  for (const full of [[...pieces, ...things], pieces]) {
    if (BACKED.includes(kind)) for (const turn of [0, 1, 3, 2] as Turn[]) {
      const at = nearestFree(kind, turn, room, turn === 3 ? right : room.x, turn === 2 ? down : room.y, full, turn % 2 ? 'y' : 'x');
      if (at) return { ...at, turn };
    }
    if (kind === 'plant' || kind === 'boxes') {
      const corners = [[room.x, down], [right, room.y], [right, down], [room.x, room.y]].map(([x, y]) => ({ at: nearestFree(kind, 0, room, x, y, full), x, y })).filter((c) => c.at);
      const far = (c: (typeof corners)[number]) => Math.hypot(c.at!.x - c.x, c.at!.y - c.y);
      const best = corners.find((c) => far(c) < 20) ?? corners.sort((a, b) => far(a) - far(b))[0];
      if (best) return { ...best.at!, turn: 0 };
      continue;
    }
    for (const turn of [0, 1] as Turn[]) {
      const at = kind === 'bed' ? nearestFree(kind, turn, room, room.x, room.y, full) : nearestFree(kind, turn, room, mid.x, mid.y, full);
      if (at) return { ...at, turn };
    }
  }
  return undefined;
}

// Two chests in one room are "chest 1" and "chest 2" until someone names them. 0: there is only one.
export function pieceNumber(pieces: Piece[], piece: Piece): number {
  const same = pieces.filter((p) => p.kind === piece.kind && p.roomId === piece.roomId && !p.name);
  return same.length > 1 ? same.findIndex((p) => p.id === piece.id) + 1 : 0;
}
