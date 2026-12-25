import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { moveDates, renew } from '../src/exampleDays';
import { exampleStories, seedHome, seedItems } from '../src/seed';

// Ordinary days and awkward ones: the ends of months, New Year, a leap day.
const DAYS = ['2026-12-25', '2026-12-31', '2027-01-01', '2027-01-31', '2027-03-01', '2027-03-31', '2028-02-29', '2028-10-31'];

const dates = (value: unknown, path = ''): { path: string; day: string }[] =>
  typeof value === 'string' ? (/^\d{4}-\d{2}-\d{2}/.test(value) ? [{ path, day: value.slice(0, 10) }] : [])
    : value && typeof value === 'object' ? Object.entries(value).flatMap(([k, v]) => dates(v, `${path}/${k}`)) : [];

// What is still to happen, and everything else.
function split(day: string) {
  const { outings, visits, calls, services, activities, ...rest } = seedHome(day);
  const coming = [...visits.filter((v) => v.status === 'planned'), ...calls.filter((c) => c.status === 'planned'), ...activities.filter((a) => a.status !== 'attended')];
  const jobs = services.filter((s) => s.status === 'booked' || s.status === 'open');
  const past = [visits.filter((v) => v.status === 'done'), calls.filter((c) => c.status === 'done'), activities.filter((a) => a.status === 'attended'),
    services.map((s) => (jobs.includes(s) ? { ...s, date: undefined } : s)), rest, seedItems(day), exampleStories(day)];
  return { coming: [...coming, ...jobs].map((x) => x.date!), past };
}

describe('the example family, on any day', () => {
  for (const day of DAYS) {
    it(`${day}: what is planned is still to come`, () => {
      const { coming } = split(day);
      assert.equal(coming.length, 7);
      for (const date of coming) assert.ok(date >= day, `${date} has passed`);
    });
    it(`${day}: what has happened lies behind`, () => {
      const seen = split(day).past.flatMap((p, i) => dates(p, String(i)));
      assert.ok(seen.length > 100);
      for (const { path, day: date } of seen) assert.ok(date <= day, `${path} is ${date}`);
    });
    it(`${day}: her last letter is from a month before, with its thank-you`, () => {
      const [letter] = seedHome(day).letters, thanks = seedItems(day).filter((i) => letter.itemIds.includes(i.id)).flatMap((i) => i.thanks);
      assert.ok(letter.month < day.slice(0, 7), `${letter.month} is not over yet`);
      assert.equal(letter.id, `l-${letter.month}`);
      assert.ok(thanks.some((t) => t.at.startsWith(letter.month)), 'the printed letter would have no thank-you');
      assert.ok(letter.mailedAt! >= `${letter.month}-01`);
    });
  }
  it('is close to today: the last visit days ago, a helper tomorrow', () => {
    const home = seedHome('2026-12-25');
    assert.equal(home.visits.find((v) => v.status === 'done')!.date, '2026-12-21');
    assert.equal(home.visits.find((v) => v.status === 'planned')!.date, '2027-01-04');
    assert.equal(home.services.find((s) => s.status === 'booked')!.date, '2026-12-26');
  });
  it('tells each item\'s journey in order', () => {
    for (const item of seedItems('2026-12-25')) {
      const steps = [...item.journey, ...item.thanks].map((s) => s.at);
      assert.deepEqual(steps, [...steps].sort(), item.id);
    }
  });
  it('speaks of no season or month, so its words are never out of date', () => {
    const { services, fieldNotes, calls, letters } = seedHome('2026-12-25');
    const words = JSON.stringify([services, fieldNotes, calls, letters].flat().map((r) => ({ ...r, date: 0, month: 0 })));
    assert.doesNotMatch(words, /spring|summer|autumn|winter|tomato|January|February|March|April|June|July|August|September|October|November|December|[春夏秋冬]|トマト|\d月/i);
  });
});

describe('moving dates', () => {
  it('moves every day in a record and keeps the time, the words and the numbers', () => {
    const record = { at: '2026-12-31T10:00:00+09:00', year: '1972', steps: [{ date: '2026-12-31 14:00', by: 'Yui', hours: 2 }], none: null };
    assert.deepEqual(moveDates(record, 1), { at: '2027-01-01T10:00:00+09:00', year: '1972', steps: [{ date: '2027-01-01 14:00', by: 'Yui', hours: 2 }], none: null });
  });
});

describe('bringing saved example records up to today', () => {
  const example = (n: number) => moveDates([
    { id: 'v5', status: 'planned', date: '2026-10-24' },
    { id: 'desk', name: 'Desk', share: { at: '2026-10-10' }, journey: [{ at: '2026-10-10', stage: 'home' }, { at: '2026-10-10', stage: 'sorted' }] },
  ], n);
  const today = (saved: unknown[]) => renew(saved, example(0), example(72));

  it('moves the ones nobody has touched', () => {
    assert.deepEqual(today(example(0)), example(72));
  });
  it('leaves what a person added', () => {
    const mine = { id: 'mine', status: 'planned', date: '2026-10-24' };
    assert.deepEqual(today([mine, ...example(0)]), [mine, ...example(72)]);
  });
  it('leaves a visit that has taken place since', () => {
    const visit = { id: 'v5', status: 'done', date: '2026-10-24' };
    assert.deepEqual(today([visit]), [visit]);
  });
  it('leaves a day that a person chose, and moves the rest of the record', () => {
    const [, desk] = example(0), [, moved] = example(72);
    assert.deepEqual(today([{ ...desk, name: 'Her desk', share: { at: '2026-12-20' } }]), [{ ...moved, name: 'Her desk', share: { at: '2026-12-20' } }]);
  });
  it('leaves a history that someone has added to', () => {
    const [, desk] = example(0) as { journey?: unknown[] }[], journey = [...desk.journey!, { at: '2026-12-20', stage: 'delivered' }];
    assert.deepEqual((today([{ ...desk, journey }])[0] as typeof desk).journey, journey);
  });
  it('never gives her two letters for one month', () => {
    const letter = (month: string) => ({ id: `l-${month}`, month, status: 'mailed' }), written = { ...letter('2026-11'), status: 'draft' };
    assert.deepEqual(renew([written, letter('2026-10')], [letter('2026-10')], [letter('2026-11')]), [written, letter('2026-10')]);
  });
});
