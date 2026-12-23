import crypto from 'node:crypto';
import express, { type Response } from 'express';
import { PIECES, areaOf, firstPlace, insideRoom, nearSpot, roomTakes, settle, slotPlace, slotTaken, type Home, type KeptAt, type Piece, type PieceKind, type Turn } from '@kakehashi/shared';
import { UNDO_MS, type ItemStore } from './items';

// Making the house look like her real home: adding furniture, moving, turning and naming it, and taking it away.
// The things kept in a piece always go with it. When it is taken away they are put on the floor close by, and
// bringing it back within a day puts them where they were.
export interface RemovedPiece { homeId: string; piece: Piece; index: number; at: string; kept: { id: string; kept: KeptAt; x: number; y: number }[] }
export type FurnitureStore = Pick<ItemStore, 'home' | 'items' | 'save' | 'now'> & { removedPieces: () => RemovedPiece[] };

const MOST = 60;
const NO_ROOM = 'There is not enough room for it there.';

export function furnitureRouter(store: FurnitureStore) {
  const r = express.Router();
  const now = store.now ?? Date.now;
  const fail = (res: Response, status: number, error: string) => { res.status(status).json({ error }); };
  const itemsOf = (home: Home) => store.items().filter((i) => i.homeId === home.id);
  const name = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 40) : '') || undefined;
  const isTurn = (v: unknown): v is Turn => v === 0 || v === 1 || v === 2 || v === 3;

  // Everything kept in a piece goes where it goes, and things on the floor step aside for it.
  const settleItems = (home: Home, piece: Piece) => {
    const all = itemsOf(home), room = home.rooms.find((x) => x.id === piece.roomId)!, a = areaOf(piece);
    for (const i of all) {
      if (i.kept?.piece === piece.id) { const { x, y } = slotPlace(piece, i.kept.slot); Object.assign(i, { x, y, roomId: piece.roomId }); }
      else if (!i.kept && i.roomId === room.id && i.x > a.x - 8 && i.x < a.x + a.w + 8 && i.y > a.y - 8 && i.y < a.y + a.h + 8) Object.assign(i, insideRoom(room, i.x, i.y, home.furniture));
    }
  };
  const reply = (res: Response, home: Home, status = 200, id?: string) => {
    store.save();
    res.status(status).json({ furniture: home.furniture ?? [], items: itemsOf(home), id });
  };

  r.post('/api/home/:id/furniture', (req, res) => {
    const home = store.home(req.params.id);
    if (!home) return fail(res, 404, 'Home not found.');
    const { kind, roomId, x, y, turn } = req.body ?? {}, pieces = (home.furniture ??= []);
    if (typeof kind !== 'string' || !Object.hasOwn(PIECES, kind)) return fail(res, 400, 'Choose a piece of furniture.');
    const room = home.rooms.find((o) => o.id === roomId);
    if (!room || !roomTakes(room, kind as PieceKind)) return fail(res, 400, 'Choose another room for it.');
    if (pieces.length >= MOST) return fail(res, 409, `A home can have up to ${MOST} pieces of furniture.`);
    const facing: Turn = isTurn(turn) ? turn : 0, asked = Number.isFinite(x) && Number.isFinite(y) && settle(kind as PieceKind, facing, room, x, y, pieces);
    const to = asked ? { ...asked, turn: facing } : firstPlace(kind as PieceKind, room, pieces, itemsOf(home).filter((i) => !i.kept && i.roomId === room.id));
    if (!to) return fail(res, 409, NO_ROOM);
    const piece: Piece = { id: `piece-${crypto.randomBytes(4).toString('hex')}`, roomId: room.id, kind: kind as PieceKind, ...to, name: name(req.body.name) };
    pieces.push(piece);
    settleItems(home, piece);
    reply(res, home, 201, piece.id);
  });

  // Move, turn or name a piece.
  r.post('/api/home/:id/furniture/:pieceId', (req, res) => {
    const home = store.home(req.params.id), piece = home?.furniture?.find((p) => p.id === req.params.pieceId);
    if (!home || !piece) return fail(res, 404, 'Furniture not found.');
    const { roomId, x, y, turn } = req.body ?? {};
    if (turn !== undefined && !isTurn(turn)) return fail(res, 400, 'Choose which way it faces.');
    const room = home.rooms.find((o) => o.id === (roomId ?? piece.roomId)), others = home.furniture!.filter((p) => p !== piece);
    if (!room || (room.id !== piece.roomId && !roomTakes(room, piece.kind))) return fail(res, 400, 'Choose another room for it.');
    if (roomId !== undefined || x !== undefined || y !== undefined || turn !== undefined) {
      const facing: Turn = turn ?? piece.turn ?? 0, aimed = Number.isFinite(x) && Number.isFinite(y);
      const at = aimed ? settle(piece.kind, facing, room, x, y, others) : room.id === piece.roomId ? settle(piece.kind, facing, room, piece.x, piece.y, others) : undefined;
      const to = at ? { ...at, turn: facing } : !aimed && room.id !== piece.roomId ? firstPlace(piece.kind, room, others, itemsOf(home).filter((i) => !i.kept && i.roomId === room.id)) : undefined;
      if (!to) return fail(res, 409, NO_ROOM);
      Object.assign(piece, to, { roomId: room.id });
      settleItems(home, piece);
    }
    if (req.body?.name !== undefined) piece.name = name(req.body.name);
    reply(res, home, 200, piece.id);
  });

  r.delete('/api/home/:id/furniture/:pieceId', (req, res) => {
    const home = store.home(req.params.id), index = home?.furniture?.findIndex((p) => p.id === req.params.pieceId) ?? -1;
    if (!home || index < 0) return fail(res, 404, 'Furniture not found.');
    const [piece] = home.furniture!.splice(index, 1), room = home.rooms.find((o) => o.id === piece.roomId)!, all = itemsOf(home);
    const record: RemovedPiece = { homeId: home.id, piece, index, at: new Date(now()).toISOString(), kept: [] };
    for (const i of all.filter((o) => o.kept?.piece === piece.id)) {
      const kept = i.kept!, to = nearSpot(room, i.x, i.y, all.filter((o) => o !== i && !o.kept && o.roomId === room.id), home.furniture);
      delete i.kept;
      Object.assign(i, to);
      record.kept.push({ id: i.id, kept, ...to });
    }
    const list = store.removedPieces();
    for (const old of list.filter((o) => now() - Date.parse(o.at) > UNDO_MS)) list.splice(list.indexOf(old), 1);
    list.push(record);
    reply(res, home);
  });

  r.post('/api/home/:id/furniture/:pieceId/restore', (req, res) => {
    const home = store.home(req.params.id), list = store.removedPieces();
    const k = list.findIndex((o) => o.homeId === req.params.id && o.piece.id === req.params.pieceId && now() - Date.parse(o.at) <= UNDO_MS);
    if (!home || k < 0) return fail(res, 404, 'This can no longer be brought back.');
    const { piece, index, kept } = list[k], room = home.rooms.find((o) => o.id === piece.roomId), pieces = (home.furniture ??= []);
    const at = room && settle(piece.kind, piece.turn ?? 0, room, piece.x, piece.y, pieces);
    if (!at) return fail(res, 409, NO_ROOM);
    list.splice(k, 1);
    pieces.splice(Math.min(index, pieces.length), 0, Object.assign(piece, at));
    // Only things nobody has moved since go back in.
    for (const was of kept) {
      const i = itemsOf(home).find((o) => o.id === was.id);
      if (i && !i.kept && i.roomId === piece.roomId && i.x === was.x && i.y === was.y && !slotTaken(itemsOf(home), piece.id, was.kept.slot)) i.kept = was.kept;
    }
    settleItems(home, piece);
    reply(res, home, 200, piece.id);
  });

  return r;
}
