import { addDays } from '@kakehashi/shared';

// The example family is written as if today were this day. Its dates then move along with the real today,
// so a visitor always finds a helper coming tomorrow and a visit next week.
export const STORY_DAY = '2026-10-14';
export const sinceStory = (day: string) => Math.round((Date.parse(day) - Date.parse(STORY_DAY)) / 86400000);

export function moveDates<T>(value: T, days: number): T {
  if (typeof value === 'string') return (/^\d{4}-\d{2}-\d{2}/.test(value) ? addDays(value.slice(0, 10), days) + value.slice(10) : value) as T;
  if (Array.isArray(value)) return value.map((v) => moveDates(v, days)) as T;
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, moveDates(v, days)])) as T;
  return value;
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

// Brings saved example records up to today, in place: whatever still holds the day it was given (before) gets today's
// (after). What a person added, chose or finished since is theirs and stays as it is.
export function renew<T>(saved: T, before: T, after: T): T {
  if (Array.isArray(saved) && Array.isArray(before) && Array.isArray(after)) {
    const named = before.every((b) => b.id);
    // A history without ids (an item's journey) is the example's only until someone adds to it.
    if (!named && saved.length !== before.length) return saved;
    saved.forEach((s, k) => {
      const i = named ? before.findIndex((b) => b.id === s.id) : k;
      const taken = i >= 0 && after[i].id !== s.id && saved.some((o) => o.id === after[i].id); // her students already wrote that month's letter
      if (i >= 0 && !taken) saved[k] = renew(s, before[i], after[i]);
    });
    return saved;
  }
  if (isRecord(saved) && isRecord(before) && isRecord(after)) {
    if (saved.status === before.status) for (const k of Object.keys(saved)) if (k in before) (saved as Record<string, unknown>)[k] = renew(saved[k], before[k], after[k]);
    return saved;
  }
  return saved === before ? after : saved;
}
