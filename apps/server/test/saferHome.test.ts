import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fallFixes, freeSpot, type Home, type Item, type Room, type SafetyFix } from '@kakehashi/shared';
import { addBathAndStairs, seedHome, seedItems } from '../src/seed';

const room = (h: Home, id: string) => h.rooms.find((r) => r.id === id)!;
const inside = (r: Room, p: { x: number; y: number }) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
const gap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

// The example home as it was saved before the bath and stairs were in it.
function olderHome(): { home: Home; items: Item[] } {
  const home = seedHome(), items = seedItems();
  home.rooms = home.rooms.filter((r) => r.status !== 'safety');
  home.safety = home.safety.filter((f) => home.rooms.some((r) => r.id === f.roomId));
  Object.assign(room(home, 'kitchen'), { x: 180, y: 10, w: 130, h: 80, photos: ['/files/sink.jpg'] });
  Object.assign(room(home, 'storage'), { x: 120, y: 130, w: 60, h: 100, status: 'now' });
  return { home, items };
}

describe('the bath and stairs in the example home', () => {
  const home = seedHome();
  it('are places to make safer, not rooms to sort', () => {
    assert.deepEqual(home.rooms.filter((r) => r.status === 'safety').map((r) => r.id), ['bath', 'stairs']);
    // The family page counts sorted rooms as "made safer", so these two must not add to it.
    assert.equal(home.rooms.filter((r) => r.status === 'sorted').length, 2);
  });
  it('fit the floor plan without covering another room', () => {
    for (const r of home.rooms) {
      assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 320 && r.y + r.h <= 240, r.id);
      for (const o of home.rooms) if (o !== r) assert.ok(r.x + r.w <= o.x || o.x + o.w <= r.x || r.y + r.h <= o.y || o.y + o.h <= r.y, `${r.id} covers ${o.id}`);
    }
  });
  it('leave every item and fix inside its own room', () => {
    for (const p of [...home.safety, ...seedItems()]) assert.ok(inside(room(home, p.roomId), p), p.id);
  });
});

describe('ideas after a fall in the bath or on the stairs', () => {
  it('suggests what helps in a bath, and never a floor light in a wet room', () => {
    assert.deepEqual(fallFixes([], 'bath', false).ideas, ['handrail', 'nonslip', 'step']);
    assert.deepEqual(fallFixes([], 'bath', true).ideas, ['handrail', 'nonslip', 'step']);
  });
  it('offers a sliding door once the first ideas are in the plan', () => {
    const f: SafetyFix = { id: 'a', roomId: 'bath', kind: 'step', amount: 1, status: 'suggested', x: 0, y: 0 };
    assert.deepEqual(fallFixes([f], 'bath', false).ideas, ['handrail', 'nonslip', 'door']);
  });
  it('never suggests removing a step from the stairs', () => {
    assert.deepEqual(fallFixes([], 'stairs', false).ideas, ['handrail', 'light', 'nonslip']);
    assert.deepEqual(fallFixes([], 'stairs', true).ideas, ['light', 'handrail', 'nonslip']);
  });
});

describe('where a new marker goes', () => {
  it('stays in the room and clear of the others, even in a small one', () => {
    const home = seedHome();
    for (const r of home.rooms) {
      const taken = [...home.safety.filter((f) => f.roomId === r.id), ...seedItems().filter((i) => i.roomId === r.id)].map(({ x, y }) => ({ x, y }));
      for (let n = 0; n < 2; n++) {
        const p = freeSpot(r, taken);
        assert.ok(inside(r, p), r.id);
        for (const o of taken) assert.ok(gap(p, o) >= 14, `${r.id}: ${gap(p, o)} apart`);
        taken.push(p);
      }
    }
  });
  it('still answers when the room is full', () => {
    const r = room(seedHome(), 'stairs');
    const taken: { x: number; y: number }[] = [];
    for (let n = 0; n < 30; n++) { const p = freeSpot(r, taken); assert.ok(inside(r, p)); taken.push(p); }
  });
});

describe('a home saved before this', () => {
  it('gains the bath and stairs and keeps what was recorded', () => {
    const { home, items } = olderHome();
    home.safety[0].status = 'done';
    const fixes = home.safety.length;
    addBathAndStairs(home, items);
    assert.deepEqual(home.rooms, seedHome().rooms.map((r) => (r.id === 'kitchen' ? { ...r, photos: ['/files/sink.jpg'] } : r.id === 'storage' ? { ...r, status: 'now' } : r)));
    assert.equal(home.safety[0].status, 'done');
    assert.equal(home.safety.length, fixes + 2);
  });
  it('moves anything left standing in the new bath back into its own room', () => {
    const { home, items } = olderHome();
    items.push({ ...items[0], id: 'kettle', roomId: 'kitchen', x: 295, y: 60 });
    home.safety.push({ id: 'shelf', roomId: 'storage', kind: 'light', amount: 1, status: 'agreed', x: 150, y: 150 });
    addBathAndStairs(home, items);
    for (const p of [...home.safety, ...items]) assert.ok(inside(room(home, p.roomId), p), p.id);
    assert.deepEqual(items.map(({ id, x, y }) => ({ id, x, y })).slice(0, -1), seedItems().map(({ id, x, y }) => ({ id, x, y })));
  });
  it('changes nothing the second time', () => {
    const { home, items } = olderHome();
    addBathAndStairs(home, items);
    const once = JSON.stringify([home, items]);
    addBathAndStairs(home, items);
    assert.equal(JSON.stringify([home, items]), once);
  });
});
