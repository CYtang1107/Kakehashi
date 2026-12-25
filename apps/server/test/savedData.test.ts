import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { addDays, householdDay, type Item } from '@kakehashi/shared';

// A data folder of its own, set before the store opens: a test never touches a family's data.
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'kakehashi-'));
process.env.DATA_DIR = folder;
const { db, keepToday, load, reset } = require('../src/db') as typeof import('../src/db');
const { HOME_ID, exampleStories, seedFall, seedHome, seedItems } = require('../src/seed') as typeof import('../src/seed');
after(() => fs.rmSync(folder, { recursive: true, force: true }));

const today = householdDay();
const mine: Item = { id: 'mine', homeId: HOME_ID, roomId: 'living', name: 'Tea tin', glyph: '茶', decision: 'open', x: 100, y: 60, thanks: [],
  journey: [{ at: '2026-10-16T10:00:00+09:00', stage: 'home', by: 'Michiko Tanaka' }] };
const open = (saved: object) => { fs.writeFileSync(path.join(folder, 'db.json'), JSON.stringify(saved)); return load(); };
const file = (day: string) => ({ homes: [seedHome(day)], items: seedItems(day), examples: exampleStories(day), removed: [], removedPieces: [], fall: [seedFall()] });

describe('opening a family\'s saved data', () => {
  it('starts with the example when there is none', () => {
    fs.rmSync(path.join(folder, 'db.json'), { force: true });
    assert.equal(load().items.length, 7);
    assert.ok(fs.existsSync(path.join(folder, 'db.json')));
  });
  it('never throws it away because an example item was removed', () => {
    const saved = { ...file(today), day: today, items: [...seedItems(today).filter((i) => i.id !== 'sunglasses'), mine] };
    assert.deepEqual(open(saved).items.map((i) => i.id), saved.items.map((i) => i.id));
  });
  it('never throws it away because a helper took the only open job', () => {
    const saved = { ...file(today), day: today, items: [...seedItems(today), mine] };
    saved.homes[0].services.find((s) => s.status === 'open')!.status = 'booked';
    assert.ok(open(saved).items.some((i) => i.id === 'mine'));
  });
  it('keeps a file from the version before this one too', () => {
    assert.deepEqual(open({ ...file('2026-10-14'), items: [mine] }).items.map((i) => i.id), ['mine']);
  });
});

describe('the example in saved data', () => {
  const next = (d: ReturnType<typeof load>) => d.homes[0].visits.find((v) => v.id === 'v5')!.date;

  it('is moved on to today, and what the family added stays', () => {
    const opened = open({ ...file('2026-11-01'), day: '2026-11-01', items: [...seedItems('2026-11-01'), mine] });
    assert.equal(next(opened), addDays(today, 10));
    assert.equal(opened.items.find((i) => i.id === 'mine')!.journey[0].at, mine.journey[0].at);
    assert.equal(opened.examples[0].sharedAt, addDays(today, -6));
    assert.equal(opened.day, today);
  });
  it('is moved on in a file saved before the dates could move', () => {
    const old = file('2026-10-14'), item = (id: string) => old.items.find((i) => i.id === id)!;
    item('sewing').journey[2].at = '2026-10-16T10:00:00+09:00';
    item('cooker').journey[2].at = '2026-09-20T10:00:00+09:00';
    item('cooker').thanks[0].at = '2026-09-21T10:00:00+09:00';
    const opened = open(old), expected = seedItems(today);
    assert.equal(next(opened), addDays(today, 10));
    for (const id of ['sewing', 'cooker']) assert.deepEqual(opened.items.find((i) => i.id === id), expected.find((i) => i.id === id));
  });
  it('moves on when a new day starts while the server runs', () => {
    reset();
    db.items.push({ ...mine });
    const [home] = db.homes, tomorrow = addDays(today, 1);
    keepToday(db, tomorrow);
    assert.equal(next(db), addDays(today, 11));
    assert.equal(db.homes[0], home, 'a request that is still busy with her home keeps working on the same one');
    assert.equal(db.items.at(-1)!.journey[0].at, mine.journey[0].at);
    reset();
    assert.equal(next(db), addDays(today, 10));
    assert.equal(db.examples[0].sharedAt, addDays(today, -6));
  });
});
