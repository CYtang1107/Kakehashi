import crypto from 'node:crypto';
import express, { type Response } from 'express';
import sharp from 'sharp';
import { ITEM_SIZES, freeSlots, freeSpot, hasLeft, insideRoom, keptIn, slotPlace, slotTaken, fitsSlot, type Home, type Item, type ItemPhoto, type ItemSize, type KeptAt, type Room } from '@kakehashi/shared';
import { applyTouchUps, cleanFrame, cleanTouchUps, cutOut, drawCartoon, type Cartoon, type Mask } from './cartoon';

// Adding items to the house and keeping them right: the photo scan, where each item stands, changes, and
// removing one that was added by mistake. A removed item can be brought back for a day; then its files go too.
export interface RemovedItem { item: Item; index: number; at: string }
export interface ItemStore {
  home: (id: string) => Home | undefined;
  items: () => Item[];
  removed: () => RemovedItem[];
  save: () => void;
  saveFile: (id: string, base64: string, mime: string) => string;
  readFile: (url: string) => Buffer;
  dropFile: (url: string) => void;
  now?: () => number;
}

export const UNDO_MS = 24 * 3600 * 1000;
const CONSENT = 'Ask her first: she needs to say it is OK to photograph this.';
const PICTURE_KINDS = ['photo', 'old-photo', 'illustration'];

// Only files made for this item. The team's demo photos are shared and stay.
const ownFiles = (i: Item) => [i.photoUrl, i.audioUrl, i.icon?.url, ...(i.photos ?? []).map((p) => p.url)]
  .filter((u): u is string => Boolean(u) && !u!.startsWith('/files/demo-'));

// Photos of an item that show the item itself, newest album last. 'main' is the one it was logged with.
const realPhotos = (i: Item) => [...(i.photoUrl ? [{ id: 'main', url: i.photoUrl, kind: 'photo' as ItemPhoto['kind'] }] : []), ...(i.photos ?? [])];

// What is kept of a photo: the right way up, no larger than needed, and without the hidden details phones add
// (such as where it was taken, which would be her address).
const cleanPhoto = async (base64: unknown) => (await sharp(Buffer.from(String(base64), 'base64')).rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer()).toString('base64');

// Finding the outline takes most of the time, so it is kept for a few minutes while a person corrects it.
const masks = new Map<string, { mask: Mask; at: number }>();
async function maskFor(photo: Buffer, frame: unknown): Promise<Mask> {
  const key = crypto.createHash('sha1').update(photo).update(JSON.stringify(cleanFrame(frame))).digest('hex');
  for (const [k, v] of masks) if (Date.now() - v.at > 10 * 60000) masks.delete(k);
  const old = masks.get(key);
  if (old) { old.at = Date.now(); return old.mask; }
  const mask = await cutOut(photo, frame);
  if (masks.size >= 6) masks.delete(masks.keys().next().value!);
  masks.set(key, { mask, at: Date.now() });
  return mask;
}

// One picture at a time: drawing is heavy work for a small server.
let line: Promise<unknown> = Promise.resolve();
export function makeCartoon(photo: Buffer, frame: unknown, touches: unknown): Promise<Cartoon | null> {
  const job = line.then(async () => {
    const mask = await maskFor(photo, frame);
    return drawCartoon(mask, applyTouchUps(mask, cleanTouchUps(touches)));
  });
  line = job.catch(() => undefined);
  return job;
}

// Sets the item's picture. Returns false when there was nothing to draw.
async function setPicture(store: ItemStore, item: Item, photo: { id: string; url: string }, frame?: unknown, touches?: unknown): Promise<boolean> {
  const c = await makeCartoon(store.readFile(photo.url), frame, touches);
  if (!c) return false;
  const old = item.icon?.url;
  item.icon = { url: store.saveFile(`${item.id}-cartoon`, c.image.toString('base64'), 'image/png'), w: c.w, h: c.h, fromId: photo.id };
  if (old && old !== item.icon.url && !old.startsWith('/files/demo-')) store.dropFile(old);
  return true;
}

// Data from the pixel-art version: remake those pictures from the same photos, once.
export async function upgradeIcons(store: ItemStore) {
  let changed = false;
  for (const item of store.items()) {
    if (!item.icon || item.icon.url) continue;
    const photo = realPhotos(item).find((p) => p.id === item.icon!.fromId);
    delete item.icon;
    changed = true;
    if (photo) await setPicture(store, item, photo).catch(() => undefined);
  }
  if (changed) store.save();
}

export function forgetRemoved(store: ItemStore) {
  const now = store.now ?? Date.now, list = store.removed();
  const old = list.filter((r) => now() - Date.parse(r.at) > UNDO_MS);
  for (const r of old) { ownFiles(r.item).forEach(store.dropFile); list.splice(list.indexOf(r), 1); }
  return old.length;
}

export function itemRouter(store: ItemStore) {
  const r = express.Router();
  const now = store.now ?? Date.now;
  const iso = () => new Date(now()).toISOString();
  const id = (p: string) => `${p}-${crypto.randomBytes(4).toString('hex')}`;
  const fail = (res: Response, status: number, error: string) => { res.status(status).json({ error }); };
  const find = (itemId: string) => store.items().find((i) => i.id === itemId);
  const roomIn = (home: Home, roomId: unknown): Room | undefined => home.rooms.find((x) => x.id === roomId && x.status !== 'safety');
  const size = (v: unknown): ItemSize | undefined => (ITEM_SIZES.includes(v as ItemSize) ? (v as ItemSize) : undefined);
  const spot = (home: Home, room: Room, x: unknown, y: unknown, self?: string) => (Number.isFinite(x) && Number.isFinite(y)
    ? insideRoom(room, x as number, y as number, home.furniture)
    : freeSpot(room, store.items().filter((i) => i.homeId === home.id && i.roomId === room.id && i.id !== self), home.furniture));
  // A place on or in a piece of furniture: in this room, big enough, and free.
  const place = (home: Home, room: Room, kept: unknown, fit: ItemSize, self?: string): { kept: KeptAt; x: number; y: number } | undefined => {
    const { piece: pieceId, slot } = (kept ?? {}) as Partial<KeptAt>;
    const piece = home.furniture?.find((p) => p.id === pieceId && p.roomId === room.id);
    if (!piece || !freeSlots(piece, fit, store.items().filter((i) => i.homeId === home.id), self).includes(slot as number)) return undefined;
    const { x, y } = slotPlace(piece, slot!);
    return { kept: { piece: piece.id, slot: slot! }, x, y };
  };
  const NO_PLACE = 'That place is taken, or too small for this item.';

  // The scan: a cartoon picture of what is inside the frame. Nothing is saved here.
  r.post('/api/cartoon', async (req, res) => {
    const { photo, itemId, photoId, frame, touches } = req.body ?? {};
    let input: Buffer;
    try {
      if (photo?.base64) input = Buffer.from(String(photo.base64), 'base64');
      else {
        const item = find(String(itemId)), p = item && realPhotos(item).find((x) => x.id === photoId);
        if (!p) return fail(res, 400, 'Choose a photo first.');
        input = store.readFile(p.url);
      }
      const c = await makeCartoon(input, frame, touches);
      if (!c) return fail(res, 422, 'Nothing was left to draw. Try a frame closer to the item.');
      res.json({ image: `data:image/png;base64,${c.image.toString('base64')}`, w: c.w, h: c.h, at: c.at });
    } catch { fail(res, 422, 'Could not read that picture.'); }
  });

  r.post('/api/items', async (req, res) => {
    const { homeId, roomId, name, nameJa, photo, estimate, photoOk, frame, touches, x, y, kept } = req.body ?? {};
    const home = store.home(homeId);
    if (!home) return fail(res, 404, 'Home not found.');
    const room = roomIn(home, roomId);
    if (!room) return fail(res, 400, 'Choose a room for this item.');
    if (typeof name !== 'string' || !name.trim()) return fail(res, 400, 'Give the item a name.');
    if (photo?.base64 && photoOk !== true) return fail(res, 403, CONSENT);
    const fit = size(req.body.size) ?? 'medium', spotted = kept ? place(home, room, kept, fit) : spot(home, room, x, y);
    if (!spotted) return fail(res, 409, NO_PLACE);
    let picture = '';
    if (photo?.base64) try { picture = await cleanPhoto(photo.base64); } catch { return fail(res, 422, 'Could not read that picture.'); }
    const itemId = id('item');
    const item: Item = {
      id: itemId, homeId, roomId, name: name.trim().slice(0, 80), nameJa: typeof nameJa === 'string' ? nameJa.trim().slice(0, 80) || undefined : undefined,
      glyph: name.trim().slice(0, 1).toUpperCase(), decision: 'open', estimate, size: fit,
      ...spotted,
      journey: [{ at: iso(), stage: 'home', by: home.seniorName, note: 'Logged on a visit' }],
      thanks: [],
    };
    if (picture) {
      item.photoOk = iso();
      item.photoUrl = store.saveFile(itemId, picture, 'image/webp');
      await setPicture(store, item, { id: 'main', url: item.photoUrl }, frame, touches).catch(() => false);
    }
    store.items().push(item);
    store.save();
    res.status(201).json(item);
  });

  // Fix a name, a size or a place.
  r.post('/api/items/:id/details', (req, res) => {
    const item = find(req.params.id), home = item && store.home(item.homeId);
    if (!item || !home) return fail(res, 404, 'Item not found.');
    const { name, nameJa, roomId, x, y, kept } = req.body ?? {};
    if (name !== undefined && (typeof name !== 'string' || !name.trim())) return fail(res, 400, 'Give the item a name.');
    const moving = roomId !== undefined || x !== undefined || y !== undefined || kept !== undefined;
    if (moving && hasLeft(item)) return fail(res, 409, 'This item has left the house, so its old place stays as it was.');
    const room = roomIn(home, roomId ?? item.roomId);
    if (moving && !room) return fail(res, 400, 'Choose a room for this item.');
    const fit = size(req.body.size) ?? item.size ?? 'medium', spotNow = keptIn(home.furniture, item);
    const to = kept ? place(home, room!, kept, fit, item.id) : moving ? spot(home, room!, x, y, item.id)
      : spotNow && !fitsSlot(spotNow.slot, fit) && !hasLeft(item) ? spot(home, room!, undefined, undefined, item.id) : undefined; // too big for its place now: onto the floor
    if (kept && !to) return fail(res, 409, NO_PLACE);
    if (name !== undefined) { item.name = name.trim().slice(0, 80); item.glyph = item.name.slice(0, 1).toUpperCase(); }
    if (typeof nameJa === 'string') item.nameJa = nameJa.trim().slice(0, 80) || undefined;
    item.size = size(req.body.size) ?? item.size;
    if (to) { delete item.kept; Object.assign(item, to, { roomId: room!.id }); }
    store.save();
    res.json(item);
  });

  // For something added by mistake. An item with a handover on record is proof of where it went, so it stays.
  r.delete('/api/items/:id', (req, res) => {
    const list = store.items(), index = list.findIndex((i) => i.id === req.params.id), item = list[index];
    if (!item) return fail(res, 404, 'Item not found.');
    if (item.delivery || item.journey.some((j) => j.stage !== 'home' && j.stage !== 'sorted')) return fail(res, 409, 'This item has a handover record, so it stays in the house history.');
    forgetRemoved(store);
    list.splice(index, 1);
    store.removed().push({ item, index, at: iso() });
    store.save();
    res.json({ id: item.id });
  });
  r.post('/api/items/:id/restore', (req, res) => {
    forgetRemoved(store);
    const list = store.removed(), k = list.findIndex((x) => x.item.id === req.params.id);
    if (k < 0) return fail(res, 404, 'This item can no longer be brought back.');
    const [{ item, index }] = list.splice(k, 1), home = store.home(item.homeId), room = home && roomIn(home, item.roomId);
    const was = item.kept && keptIn(home?.furniture, item);
    if (was && !slotTaken(store.items(), was.piece.id, item.kept!.slot)) { // the furniture may have moved since
      const { x, y } = slotPlace(was.piece, item.kept!.slot);
      Object.assign(item, { x, y, roomId: was.piece.roomId });
    } else if (item.kept && home && room) { // something else is there now, or the furniture is gone
      delete item.kept;
      Object.assign(item, spot(home, room, undefined, undefined));
    }
    store.items().splice(Math.min(index, store.items().length), 0, item);
    store.save();
    res.json(item);
  });

  // Add a picture to an item's album (students). Illustrations are labelled in the app; photos are never public
  // unless she shares them.
  r.post('/api/items/:id/photos', async (req, res) => {
    const item = find(req.params.id);
    if (!item) return fail(res, 404, 'Item not found.');
    const { base64, mime, kind, caption, by, photoOk } = req.body ?? {};
    if (!PICTURE_KINDS.includes(kind)) return fail(res, 400, 'Say what kind of picture this is.');
    if (!base64 || !String(mime ?? '').startsWith('image/')) return fail(res, 400, 'Choose a picture.');
    if (String(base64).length > 12_000_000) return fail(res, 413, 'That picture is too large.');
    if (kind !== 'illustration' && photoOk !== true) return fail(res, 403, CONSENT);
    let picture: string;
    try { picture = await cleanPhoto(base64); } catch { return fail(res, 422, 'Could not read that picture.'); }
    const photos = (item.photos ??= []);
    if (photos.length >= 12) return fail(res, 400, 'An item can have up to 12 pictures.');
    if (kind !== 'illustration') item.photoOk = iso();
    photos.push({ id: id('ph'), url: store.saveFile(item.id, picture, 'image/webp'), kind, caption: caption ? String(caption).trim().slice(0, 140) : undefined, by: String(by || 'Student').slice(0, 40), at: iso() });
    store.save();
    res.status(201).json(item);
  });

  // The item's cartoon picture from one of its real photos, or back to the drawn one with reset.
  r.post('/api/items/:id/icon', async (req, res) => {
    const item = find(req.params.id);
    if (!item) return fail(res, 404, 'Item not found.');
    if (req.body?.reset) {
      if (item.icon && !item.icon.url.startsWith('/files/demo-')) store.dropFile(item.icon.url);
      delete item.icon; store.save(); res.json(item); return;
    }
    const all = realPhotos(item), photo = all.find((p) => p.id === req.body?.photoId) ?? all.find((p) => p.kind === 'photo');
    if (!photo) return fail(res, 400, 'Add a photo of the item first.');
    if (photo.kind !== 'photo') return fail(res, 400, 'Make the picture from a photo of the item itself.');
    try {
      if (!await setPicture(store, item, photo, req.body?.frame, req.body?.touches)) return fail(res, 422, 'Nothing was left to draw. Try a frame closer to the item.');
    } catch { return fail(res, 422, 'Could not read that picture.'); }
    store.save();
    res.json(item);
  });

  return r;
}
