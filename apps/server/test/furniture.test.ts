import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, it } from 'node:test';
import express from 'express';
import { PIECES, areaOf, byWall, firstPlace, pieceNumber, roomTakes, settle, slotPlace, type Home, type Item, type Piece, type PieceKind, type Room, type Turn } from '@kakehashi/shared';
import { furnitureRouter, type RemovedPiece } from '../src/furniture';
import { UNDO_MS, itemRouter, type RemovedItem } from '../src/items';
import { addFurniture, seedHome, seedItems } from '../src/seed';

let home: Home, items: Item[], removedPieces: RemovedPiece[], removed: RemovedItem[], clock = 0, base = '';
const app = express();
app.use(express.json());
const store = { home: (id: string) => (id === home.id ? home : undefined), items: () => items, removed: () => removed, removedPieces: () => removedPieces, save: () => {}, saveFile: () => '', readFile: () => Buffer.alloc(0), dropFile: () => {}, now: () => clock };
app.use(furnitureRouter(store), itemRouter(store));
const server = app.listen(0);
before(() => { base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => { server.close(); });
beforeEach(() => { home = seedHome(); items = seedItems(); removed = []; removedPieces = []; clock = Date.parse('2026-12-24T00:00:00Z'); });

const call = async (method: string, path: string, body?: unknown) => {
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json() };
};
const furniture = (id = '', more = '') => `/api/home/${home.id}/furniture${id && `/${id}`}${more}`;
const piece = (id: string) => home.furniture!.find((p) => p.id === id)!;
const item = (id: string) => items.find((i) => i.id === id)!;
const roomOf = (id: string) => home.rooms.find((r) => r.id === id)!;

// The promises: every piece is inside its own room, none stand in each other, and things are where they are kept.
function sound() {
  for (const p of home.furniture!) {
    const a = areaOf(p), r = roomOf(p.roomId);
    assert.ok(a.x >= r.x && a.y >= r.y && a.x + a.w <= r.x + r.w && a.y + a.h <= r.y + r.h, `${p.id} is inside its room`);
    for (const q of home.furniture!) if (q !== p && q.roomId === p.roomId) {
      const b = areaOf(q);
      assert.ok(a.x >= b.x + b.w || b.x >= a.x + a.w || a.y >= b.y + b.h || b.y >= a.y + a.h, `${p.id} and ${q.id} are apart`);
    }
  }
  for (const i of items) {
    const r = roomOf(i.roomId);
    assert.ok(i.x >= r.x && i.x <= r.x + r.w && i.y >= r.y && i.y <= r.y + r.h, `${i.id} is in its room`);
    if (i.kept) {
      const p = piece(i.kept.piece), at = slotPlace(p, i.kept.slot);
      assert.deepEqual([i.x, i.y, i.roomId], [at.x, at.y, p.roomId], `${i.id} is in its place`);
    } else for (const p of home.furniture!.filter((o) => o.roomId === i.roomId)) {
      const a = areaOf(p);
      assert.ok(i.x <= a.x || i.x >= a.x + a.w || i.y <= a.y || i.y >= a.y + a.h, `${i.id} is not under ${p.id}`);
    }
  }
}

describe('where furniture fits', () => {
  it('faces four ways, and what it holds turns with it', () => {
    const p = (turn: Turn): Piece => ({ id: 'c', roomId: 'r', kind: 'chest', x: 100, y: 100, turn });
    const front = ([0, 1, 2, 3] as Turn[]).map((t) => { const { x, y } = slotPlace(p(t), 0); return [Math.sign(Math.round((x - 100) / 13)), Math.sign(Math.round((y - 100) / 13))]; });
    assert.deepEqual(front, [[-1, 1], [1, 1], [1, -1], [-1, -1]]); // the left drawer, seen from the front each time
    assert.deepEqual([areaOf(p(2)), areaOf(p(3))], [areaOf(p(0)), areaOf(p(1))]);
  });
  it('stands against the wall it is put down next to, facing the room', () => {
    const r: Room = { ...roomOf('living') };
    const near = (x: number, y: number) => byWall('shelf', 0, r, x, y).turn;
    assert.deepEqual([near(90, 15), near(14, 70), near(90, 126), near(176, 70)], [0, 1, 2, 3]);
    assert.equal(byWall('shelf', 3, r, 90, 70).turn, 3, 'left as it was in the middle of the room');
    assert.equal(byWall('table', 0, r, 14, 70).turn, 0, 'a table has no back');
  });
  it('finds a place for every kind of furniture in an empty room', () => {
    for (const kind of Object.keys(PIECES) as PieceKind[]) assert.ok(firstPlace(kind, roomOf('living')), kind);
  });
  it('puts a new plant in a free corner, not behind the furniture in the middle', () => {
    const r: Room = roomOf('washitsu'), chest: Piece = { id: 'c', roomId: r.id, kind: 'chest', x: 263, y: 171, turn: 2 };
    const first = firstPlace('plant', r, [chest])!;
    assert.ok(first.x < r.x + 20 && first.y > r.y + r.h - 20, `the near left corner, not ${first.x},${first.y}`);
    const second = firstPlace('plant', r, [chest, { id: 'p', roomId: r.id, kind: 'plant', ...first }])!;
    assert.ok(second.x > r.x + r.w - 20 && second.y < r.y + 20, 'then the next corner');
  });
  it('leaves room to pull out a drawer', () => {
    const r: Room = roomOf('living'), at = settle('chest', 2, r, 60, r.y, [])!; // its drawers face the far wall
    assert.ok(at.y - 0.21 * 40 - 0.27 * 40 > r.y, 'an open drawer stops before the wall');
  });
  it('says no when a room is full or too small', () => {
    const tiny: Room = { ...roomOf('living'), w: 30, h: 30 };
    assert.equal(settle('bed', 0, tiny, 20, 20), undefined);
    assert.equal(firstPlace('bed', tiny), undefined);
  });
  it('keeps the stairs clear, the tub in the bath, and nothing stored in the bath', () => {
    assert.deepEqual([roomTakes(roomOf('stairs'), 'plant'), roomTakes(roomOf('bath'), 'shelf'), roomTakes(roomOf('bath'), 'tub'), roomTakes(roomOf('kitchen'), 'tub'), roomTakes(roomOf('kitchen'), 'shelf')], [false, false, true, false, true]);
  });
  it('numbers pieces of the same kind in one room until they are named', () => {
    const p = (id: string, more: Partial<Piece> = {}): Piece => ({ id, roomId: 'a', kind: 'chest', x: 0, y: 0, ...more });
    const all = [p('1'), p('2'), p('3', { roomId: 'b' }), p('4', { name: 'Grandmother’s chest' })];
    assert.deepEqual(all.slice(0, 3).map((x) => pieceNumber(all, x)), [1, 2, 0]);
  });
});

describe('arranging the example home', () => {
  it('starts sound', sound);
  it('adds a piece along a wall and says which one it is', async () => {
    const { status, body } = await call('POST', furniture(), { kind: 'chest', roomId: 'living', name: '  Father’s chest ' });
    assert.equal(status, 201);
    const added = piece(body.id);
    assert.equal(added.name, 'Father’s chest');
    assert.equal(body.furniture.length, 17);
    sound();
  });
  it('moves a chest to another room with everything in it', async () => {
    const { status, body } = await call('POST', furniture('living-chest'), { roomId: 'bedroom' });
    assert.equal(status, 200);
    assert.equal(body.items.find((i: Item) => i.id === 'sunglasses').roomId, 'bedroom');
    assert.deepEqual(item('sunglasses').kept, { piece: 'living-chest', slot: 0 });
    sound();
  });
  it('turns a wardrobe, and the kimono in it turns too', async () => {
    const before = { x: item('kimono').x, y: item('kimono').y };
    assert.equal((await call('POST', furniture('washitsu-wardrobe'), { turn: 1 })).status, 200);
    assert.equal(piece('washitsu-wardrobe').turn, 1);
    assert.notDeepEqual({ x: item('kimono').x, y: item('kimono').y }, before);
    sound();
  });
  it('steps past what is already there, and things on the floor step aside', async () => {
    const desk = item('desk'); // on the tatami floor
    assert.equal((await call('POST', furniture('washitsu-chest'), { x: desk.x, y: desk.y })).status, 200);
    sound();
    assert.equal((await call('POST', furniture('washitsu-chest'), { x: 279, y: 103 })).status, 200); // where the wardrobe is
    sound();
  });
  it('stays sound through a hundred moves', async () => {
    let seed = 7;
    const roll = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    for (let k = 0; k < 100; k++) {
      const p = home.furniture![roll(home.furniture!.length)], r = home.rooms[roll(home.rooms.length)];
      const { status } = await call('POST', furniture(p.id), { roomId: r.id, x: r.x + roll(r.w), y: r.y + roll(r.h), turn: roll(4) });
      assert.ok([200, 400, 409].includes(status));
    }
    sound();
  });
  it('puts things on the floor when their furniture is taken away, and back in with undo', async () => {
    const was = structuredClone(piece('washitsu-wardrobe')), kimono = structuredClone(item('kimono'));
    assert.equal((await call('DELETE', furniture('washitsu-wardrobe'))).status, 200);
    assert.equal(item('kimono').kept, undefined);
    assert.equal(item('kimono').roomId, 'washitsu');
    sound();
    assert.equal((await call('POST', furniture('washitsu-wardrobe', '/restore'))).status, 200);
    assert.deepEqual(piece('washitsu-wardrobe'), was);
    assert.deepEqual(item('kimono'), kimono);
    assert.equal((await call('POST', furniture('washitsu-wardrobe', '/restore'))).status, 404, 'only once');
    sound();
  });
  it('leaves an item alone that someone moved after the furniture went', async () => {
    await call('DELETE', furniture('living-shelf'));
    await call('POST', '/api/items/camera/details', { roomId: 'bedroom' });
    const there = { ...item('camera') };
    await call('POST', furniture('living-shelf', '/restore'));
    assert.deepEqual(item('camera'), there);
    sound();
  });
  it('forgets furniture that was taken away over a day ago', async () => {
    await call('DELETE', furniture('living-plant'));
    clock += UNDO_MS + 1000;
    assert.equal((await call('POST', furniture('living-plant', '/restore'))).status, 404);
  });
  it('brings back a removed item to where its furniture is now, or to the floor if that is gone', async () => {
    const box = async () => (await call('POST', '/api/items', { homeId: home.id, roomId: 'bedroom', name: 'Box', size: 'small', kept: { piece: 'bedroom-chest', slot: 0 } })).body.id as string;
    const one = await box();
    await call('DELETE', `/api/items/${one}`);
    await call('POST', furniture('bedroom-chest'), { roomId: 'storage' });
    await call('POST', `/api/items/${one}/restore`);
    assert.equal(item(one).roomId, piece('bedroom-chest').roomId);
    sound();
    await call('DELETE', `/api/items/${one}`);
    await call('DELETE', furniture('bedroom-chest'));
    await call('POST', `/api/items/${one}/restore`);
    assert.equal(item(one).kept, undefined);
    sound();
  });
  it('says no to what cannot be', async () => {
    const no = async (path: string, body: unknown) => (await call('POST', path, body)).status;
    assert.equal(await no(furniture(), { kind: 'piano', roomId: 'living' }), 400);
    assert.equal(await no(furniture(), { kind: 'toString', roomId: 'living' }), 400);
    assert.equal(await no(furniture(), { kind: 'shelf', roomId: 'stairs' }), 400);
    assert.equal(await no(furniture('living-shelf'), { roomId: 'bath' }), 400);
    assert.equal(await no(furniture('living-shelf'), { turn: 7 }), 400);
    assert.equal(await no(furniture('nothing'), { turn: 1 }), 404);
    assert.equal(await no('/api/home/other/furniture', { kind: 'shelf', roomId: 'living' }), 404);
    assert.equal(await no(furniture('living-table'), { roomId: 'storage', x: 150, y: 205 }), 409);
    let status = 201;
    for (let k = 0; k < 40 && status === 201; k++) status = await no(furniture(), { kind: 'wardrobe', roomId: 'kitchen' });
    assert.equal(status, 409, 'a full room takes no more');
    sound();
  });
  it('does not bring furniture back when the app starts again, even when all of it was taken away', async () => {
    for (const p of [...home.furniture!]) await call('DELETE', furniture(p.id));
    assert.ok(items.every((i) => !i.kept));
    sound();
    addFurniture(home, items); // what the server does with a saved home
    assert.deepEqual(home.furniture, []);
  });
  it('gives a piece a name, and takes the name away again', async () => {
    await call('POST', furniture('living-shelf'), { name: 'Father’s bookshelf' });
    assert.equal(piece('living-shelf').name, 'Father’s bookshelf');
    await call('POST', furniture('living-shelf'), { name: ' ' });
    assert.equal(piece('living-shelf').name, undefined);
  });
});
