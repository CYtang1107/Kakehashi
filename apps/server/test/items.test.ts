import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import express from 'express';
import sharp from 'sharp';
import { hasLeft, insideRoom, type Home, type Item, type Room } from '@kakehashi/shared';
import { applyTouchUps, cleanFrame, cleanTouchUps, cutOut } from '../src/cartoon';
import { UNDO_MS, forgetRemoved, itemRouter, upgradeIcons, type ItemStore, type RemovedItem } from '../src/items';

const room = (id: string, x: number, status: Room['status'] = 'now'): Room => ({ id, name: id, nameJa: id, status, x, y: 10, w: 100, h: 100, photos: [] });
const home = { id: 'h', seniorName: 'Example Person', rooms: [room('living', 10), room('kitchen', 110), room('bath', 210, 'safety')] } as unknown as Home;
const thing = (id: string, more: Partial<Item> = {}): Item => ({ id, homeId: 'h', roomId: 'living', name: id, glyph: 'X', decision: 'open', x: 40, y: 40, journey: [{ at: '2026-10-01', stage: 'home', by: 'x' }], thanks: [], ...more });

let items: Item[] = [], removed: RemovedItem[] = [], files = new Map<string, Buffer>(), clock = Date.parse('2026-12-23T00:00:00Z'), n = 0, base = '';
const store: ItemStore = {
  home: (id) => (id === 'h' ? home : undefined), items: () => items, removed: () => removed, save: () => {},
  saveFile: (id, b64) => { const u = `/files/${id}-${++n}.webp`; files.set(u, Buffer.from(b64, 'base64')); return u; },
  readFile: (u) => { const f = files.get(u); if (!f) throw new Error('missing'); return f; }, dropFile: (u) => { files.delete(u); }, now: () => clock,
};
const app = express();
app.use(express.json({ limit: '20mb' }));
app.use(itemRouter(store));
const server = app.listen(0);
const call = async (method: string, url: string, body?: unknown) => {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json() };
};

// A red teapot-like shape on a striped, busy background.
const W = 300, H = 200;
const isPot = (x: number, y: number) => ((x - 150) / 60) ** 2 + ((y - 100) / 45) ** 2 <= 1;
let potPhoto: Buffer;
const pot = () => ({ base64: potPhoto.toString('base64'), mime: 'image/png' });
const FRAME = { x: 0.25, y: 0.22, w: 0.5, h: 0.56 };

before(async () => {
  const px = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) px.set(isPot(x, y) ? [190 + (x % 9) * 3, 45, 40] : (x >> 4) % 2 ? [205, 190 - (y % 7) * 4, 150] : [90, 120, 95 + (x % 5) * 6], (y * W + x) * 3);
  potPhoto = await sharp(px, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.close(); });
beforeEach(() => { items = [thing('desk'), thing('tv', { journey: [{ at: 'a', stage: 'home', by: 'x' }, { at: 'b', stage: 'recycler', by: 'y' }] }), thing('clock')]; removed = []; files = new Map(); clock = Date.parse('2026-12-23T00:00:00Z'); });

describe('cutting an item out of its photo', () => {
  it('keeps the item and leaves the busy background out', async () => {
    const { item, photo: { w, h } } = await cutOut(potPhoto, FRAME);
    let both = 0, either = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const real = isPot((x + 0.5) * W / w, (y + 0.5) * H / h), got = item[y * w + x] === 1;
      if (real && got) both++;
      if (real || got) either++;
    }
    assert.ok(both / either > 0.95, `overlap ${(both / either).toFixed(3)}`);
  });
  it('still finds the item with a loose frame', async () => {
    const { item, photo: { w, h } } = await cutOut(potPhoto, { x: 0.1, y: 0.08, w: 0.8, h: 0.84 });
    const share = item.reduce((a, v) => a + v, 0) / (w * h), real = (Math.PI * 60 * 45) / (W * H);
    assert.ok(Math.abs(share - real) < real * 0.12, `${share.toFixed(3)} against ${real.toFixed(3)}`);
  });
  it('keeps all of each demo item it was tuned on', async () => {
    const dir = path.join(__dirname, '..', 'demo');
    const { item: desk } = await cutOut(fs.readFileSync(path.join(dir, 'demo-desk-photo.webp')), { x: 0.06, y: 0.34, w: 0.92, h: 0.61 });
    assert.ok(desk.reduce((a, v) => a + v, 0) / desk.length > 0.25, 'the whole desk, not only the paper on it');
  });
  it('rubs out and paints back where a person drew', async () => {
    const mask = await cutOut(potPhoto, FRAME), { w, h } = mask.photo, at = (m: Uint8Array, x: number, y: number) => m[Math.floor(y * h) * w + Math.floor(x * w)];
    assert.equal(at(mask.item, 0.5, 0.5), 1);
    assert.equal(at(mask.item, 0.1, 0.1), 0);
    const m = applyTouchUps(mask, [{ kind: 'rub', r: 0.04, points: [[0.4, 0.5], [0.6, 0.5]] }, { kind: 'keep', r: 0.03, points: [[0.1, 0.1]] }]);
    assert.equal(at(m, 0.5, 0.5), 0);
    assert.equal(at(m, 0.1, 0.1), 1);
    assert.equal(at(mask.item, 0.5, 0.5), 1, 'the first cut is kept, so a stroke can be undone');
  });
  it('ignores a broken frame or stroke', () => {
    assert.deepEqual(cleanFrame({ x: 'a' }), cleanFrame(undefined));
    const f = cleanFrame({ x: -4, y: 0.9, w: 9, h: 9 });
    assert.ok(f.x === 0 && f.w === 1 && Math.abs(f.y + f.h - 1) < 1e-9);
    assert.deepEqual(cleanTouchUps([null, { kind: 'rub', r: 1, points: 'x' }, { kind: 'burn', r: 0.1, points: [[0, 0]] }, { kind: 'rub', r: 0.1, points: [[2, -1], ['a', 1]] }]), [{ kind: 'rub', r: 0.1, points: [[1, 0]] }]);
  });
});

describe('scanning and adding an item', () => {
  it('shows the cartoon without saving anything', async () => {
    const r = await call('POST', '/api/cartoon', { photo: pot(), frame: FRAME });
    assert.equal(r.status, 200);
    assert.match(r.body.image, /^data:image\/png;base64,/);
    assert.ok(Math.abs(r.body.at.x + r.body.at.w / 2 - 0.5) < 0.03 && Math.abs(r.body.at.y + r.body.at.h / 2 - 0.5) < 0.03, 'it sits where the item was on the photo');
    assert.equal(files.size, 0);
  });
  it('says so when nothing is left, or the picture cannot be read', async () => {
    assert.equal((await call('POST', '/api/cartoon', { photo: pot(), frame: FRAME, touches: [{ kind: 'rub', r: 0.2, points: [[0.3, 0.5], [0.7, 0.5]] }] })).status, 422);
    assert.equal((await call('POST', '/api/cartoon', { photo: { base64: 'bm90IGEgcGljdHVyZQ==' } })).status, 422);
    assert.equal((await call('POST', '/api/cartoon', {})).status, 400);
  });
  it('needs her OK before a photo is saved', async () => {
    const r = await call('POST', '/api/items', { homeId: 'h', roomId: 'living', name: 'Teapot', photo: pot() });
    assert.equal(r.status, 403);
    assert.equal(items.length, 3);
    assert.equal(files.size, 0);
    assert.equal((await call('POST', '/api/items/desk/photos', { ...pot(), kind: 'photo' })).status, 403);
    assert.equal((await call('POST', '/api/items/desk/photos', { ...pot(), kind: 'illustration' })).status, 201);
  });
  it('puts the item on the spot that was tapped, with its size and picture', async () => {
    const r = await call('POST', '/api/items', { homeId: 'h', roomId: 'kitchen', name: ' Teapot ', size: 'small', x: 150, y: 60, photo: pot(), photoOk: true, frame: FRAME });
    assert.equal(r.status, 201);
    assert.deepEqual([r.body.name, r.body.x, r.body.y, r.body.size], ['Teapot', 150, 60, 'small']);
    assert.equal(r.body.photoOk, '2026-12-23T00:00:00.000Z');
    assert.ok(files.has(r.body.icon.url) && files.has(r.body.photoUrl));
  });
  it('forgets where a photo was taken', async () => {
    const withPlace = await sharp(potPhoto).withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '37/1 54/1 12/1' } }).jpeg().toBuffer();
    assert.ok((await sharp(withPlace).metadata()).exif, 'the test photo does carry a place');
    const r = await call('POST', '/api/items', { homeId: 'h', roomId: 'living', name: 'Teapot', photo: { base64: withPlace.toString('base64'), mime: 'image/jpeg' }, photoOk: true });
    assert.equal((await sharp(files.get(r.body.photoUrl)!).metadata()).exif, undefined);
  });
  it('keeps the spot inside the room, and finds a free one when none was tapped', async () => {
    const far = (await call('POST', '/api/items', { homeId: 'h', roomId: 'kitchen', name: 'A', x: 900, y: -5 })).body;
    assert.deepEqual([far.x, far.y], [200, 20]);
    const free = (await call('POST', '/api/items', { homeId: 'h', roomId: 'living', name: 'B', size: 'huge' })).body;
    assert.deepEqual(insideRoom(home.rooms[0], free.x, free.y), { x: free.x, y: free.y });
    assert.ok(items.filter((i) => i.roomId === 'living' && i.id !== free.id).every((i) => Math.hypot(i.x - free.x, i.y - free.y) > 30));
    assert.equal(free.size, 'medium');
    assert.equal((await call('POST', '/api/items', { homeId: 'h', roomId: 'bath', name: 'C' })).status, 400);
  });
});

describe('fixing a mistake', () => {
  it('renames, resizes and moves an item', async () => {
    const r = await call('POST', '/api/items/desk/details', { name: 'Low desk', nameJa: '文机', size: 'large', roomId: 'kitchen', x: 160, y: 70 });
    assert.deepEqual([r.body.name, r.body.nameJa, r.body.size, r.body.roomId, r.body.x, r.body.y], ['Low desk', '文机', 'large', 'kitchen', 160, 70]);
    assert.equal((await call('POST', '/api/items/desk/details', { name: '  ' })).status, 400);
    assert.equal((await call('POST', '/api/items/desk/details', { size: 'small' })).body.x, 160, 'a new size alone does not move it');
  });
  it('leaves an item that has gone where it used to stand', async () => {
    assert.equal(hasLeft(items[1]), true);
    assert.equal(hasLeft(thing('x', { journey: [{ at: 'a', stage: 'repair', by: 'x' }] })), false, 'away for repair is not gone');
    assert.equal((await call('POST', '/api/items/tv/details', { roomId: 'kitchen' })).status, 409);
    assert.equal((await call('POST', '/api/items/tv/details', { name: 'Old TV' })).status, 200);
  });
  it('removes an item and brings it back to the same place in the list', async () => {
    assert.equal((await call('DELETE', '/api/items/desk')).status, 200);
    assert.deepEqual(items.map((i) => i.id), ['tv', 'clock']);
    assert.equal((await call('POST', '/api/items/desk/restore')).status, 200);
    assert.deepEqual(items.map((i) => i.id), ['desk', 'tv', 'clock']);
    assert.equal((await call('POST', '/api/items/desk/restore')).status, 404);
  });
  it('never removes a handover record', async () => {
    assert.equal((await call('DELETE', '/api/items/tv')).status, 409);
    assert.equal(items.length, 3);
  });
  it('deletes the photos of a removed item after a day, but never the shared demo ones', async () => {
    const it0 = (await call('POST', '/api/items', { homeId: 'h', roomId: 'living', name: 'Teapot', photo: pot(), photoOk: true, frame: FRAME })).body as Item;
    files.set('/files/demo-x.webp', Buffer.from('x'));
    items.at(-1)!.photos = [{ id: 'd', url: '/files/demo-x.webp', kind: 'photo', by: 'x', at: 'x' }];
    await call('DELETE', `/api/items/${it0.id}`);
    assert.equal(files.size, 3);
    clock += UNDO_MS + 1;
    assert.equal((await call('POST', `/api/items/${it0.id}/restore`)).status, 404);
    assert.deepEqual([...files.keys()], ['/files/demo-x.webp']);
    assert.equal(forgetRemoved(store), 0);
  });
});

describe('the item picture', () => {
  it('is remade from another photo, and the old file goes', async () => {
    const added = (await call('POST', '/api/items', { homeId: 'h', roomId: 'living', name: 'Teapot', photo: pot(), photoOk: true, frame: FRAME })).body as Item;
    const again = (await call('POST', `/api/items/${added.id}/icon`, { photoId: 'main', frame: FRAME })).body as Item;
    assert.notEqual(again.icon!.url, added.icon!.url);
    assert.ok(!files.has(added.icon!.url) && files.has(again.icon!.url));
    assert.equal((await call('POST', `/api/items/${added.id}/icon`, { reset: true })).body.icon, undefined);
    assert.equal(files.size, 1, 'only the photo is left');
  });
  it('replaces pixel icons from the older version', async () => {
    files.set('/files/old.png', potPhoto);
    items = [thing('pot', { photoUrl: '/files/old.png', icon: { w: 32, h: 32, palette: [], rows: [], fromId: 'main' } as never }), thing('lost', { icon: { rows: [], fromId: 'gone' } as never })];
    await upgradeIcons(store);
    assert.match(items[0].icon!.url, /cartoon/);
    assert.equal(items[1].icon, undefined);
  });
});
