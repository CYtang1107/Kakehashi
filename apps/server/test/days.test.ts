import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { householdDay, isComing, upcoming } from '@kakehashi/shared';

describe('today', () => {
  it('is the day in Japan, where her home is', () => {
    assert.equal(householdDay(new Date('2026-12-24T14:59:00Z')), '2026-12-24');
    assert.equal(householdDay(new Date('2026-12-24T15:00:00Z')), '2026-12-25');
  });
});

describe('what comes next', () => {
  const days = (list: { date?: string }[]) => list.map((x) => x.date);
  const plan = (date?: string, status = 'planned') => ({ date, status });

  it('is never a day that has passed', () => {
    assert.deepEqual(upcoming([plan('2026-10-24')], 'planned', '2026-12-25'), []);
  });
  it('can be today', () => {
    assert.deepEqual(days(upcoming([plan('2026-12-25'), plan('2026-12-25 14:00')], 'planned', '2026-12-25')), ['2026-12-25', '2026-12-25 14:00']);
  });
  it('is the soonest first, whatever order they were saved in', () => {
    const saved = [plan('2027-01-20'), plan('2026-12-28'), plan('2027-01-04')];
    assert.deepEqual(days(upcoming(saved, 'planned', '2026-12-25')), ['2026-12-28', '2027-01-04', '2027-01-20']);
    assert.deepEqual(days(saved), ['2027-01-20', '2026-12-28', '2027-01-04'], 'the saved list keeps its order');
  });
  it('leaves out what is done and what has no day yet', () => {
    assert.deepEqual(upcoming([plan('2026-12-28', 'done'), plan(undefined)], 'planned', '2026-12-25'), []);
  });
});

describe('a day to plan for', () => {
  const ok = (date: string) => isComing(date, '2026-12-25');
  it('is today or later', () => {
    assert.deepEqual(['2026-12-24', '2026-12-25', '2027-01-04'].map(ok), [false, true, true]);
  });
  it('is written in full, and really exists', () => {
    assert.deepEqual(['', '2027-1-4', '4 January', '2027-02-30', '2027-13-01', '2027-01-04 14:00'].map(ok), [false, false, false, false, false, false]);
  });
});
