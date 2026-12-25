import fs from 'node:fs';
import path from 'node:path';
import { householdDay, type Home, type HomeFall, type Item, type PublicStory } from '@kakehashi/shared';
import { STORY_DAY, renew } from './exampleDays';
import type { RemovedPiece } from './furniture';
import type { RemovedItem } from './items';
import { addBathAndStairs, addFurniture, demoIcon, exampleStories, seedFall, seedHome, seedItems, seedSize } from './seed';

// A small JSON-file store. Good enough for a pilot with a handful of families.
export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'db.json');

interface Db {
  day?: string; // the day the example's dates were last moved to
  homes: Home[];
  items: Item[];
  examples: PublicStory[]; // invented stories from other towns, so the demo globe is not empty
  removed: RemovedItem[]; // taken out by mistake or on purpose; can be brought back for a day
  removedPieces: RemovedPiece[]; // furniture taken away; can be brought back for a day too
  fall: HomeFall[]; // kept apart from homes, which every role can read: this holds the alarms she cancelled
}

fs.mkdirSync(UPLOAD_DIR, { recursive: true });
// The team's own demo photos (apps/server/demo, committed) are copied in, so the hosted demo has them too;
// a demo file that was remade (newer) replaces the old copy.
const DEMO_DIR = path.resolve(__dirname, '..', 'demo');
for (const f of fs.existsSync(DEMO_DIR) ? fs.readdirSync(DEMO_DIR) : []) {
  const from = path.join(DEMO_DIR, f), to = path.join(UPLOAD_DIR, f);
  if (!fs.existsSync(to) || fs.statSync(from).mtimeMs > fs.statSync(to).mtimeMs) fs.copyFileSync(from, to);
}

const example = (day: string) => ({ homes: [seedHome(day)], items: seedItems(day), examples: exampleStories(day) });

function fresh(day = householdDay()): Db {
  return { day, ...example(day), removed: [], removedPieces: [], fall: [seedFall()] };
}

// A file saved before the dates could move holds the story's own days, three of which were different then.
function firstExample() {
  const first = example(STORY_DAY), item = (id: string) => first.items.find((i) => i.id === id)!;
  item('sewing').journey[2].at = '2026-10-16T10:00:00+09:00';
  item('cooker').journey[2].at = '2026-09-20T10:00:00+09:00';
  item('cooker').thanks[0].at = '2026-09-21T10:00:00+09:00';
  return first;
}

// The example family's dates move along with today; whatever a real family recorded keeps its own.
export function keepToday(d: Db = db, today = householdDay()) {
  if (d.day === today) return;
  const before = d.day ? example(d.day) : firstExample(), after = example(today);
  renew(d.homes, before.homes, after.homes);
  renew(d.items, before.items, after.items);
  renew(d.examples, before.examples, after.examples);
  d.day = today;
}

// Older data files from earlier versions lack newer fields; demo data is simply re-seeded. A file with a day, or with
// fall alerts, has every field: it is a family's own data, whatever they have removed or finished in it.
const isCurrent = (d: Db) => Boolean(d.day || d.fall) || Array.isArray(d.examples) && d.items.some((i) => i.id === 'sunglasses') && d.homes.every((h) => Array.isArray(h.activities) && Array.isArray(h.letters) && Array.isArray(h.fieldNotes) && Array.isArray(h.safety) && Array.isArray(h.future?.familyNotes) && Array.isArray(h.services) && Array.isArray(h.places) && h.places.some((p) => p.mine) && Array.isArray(h.outings) && Array.isArray(h.weather?.checks) && Array.isArray(h.pay) && h.services.some((s) => s.status === 'open') && d.items.some((i) => i.share) && d.items.some((i) => typeof i.hearts === 'number') && d.items.some((i) => i.delivery) && h.students.every((s) => s.passed) && h.rooms.every((r) => Array.isArray(r.photos)));

export function load(): Db {
  try {
    const d = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) as Db;
    if (!isCurrent(d)) throw new Error('outdated');
    // Added later than the rest; no need to reset a family's data for them.
    d.fall ??= [seedFall()];
    d.removed ??= [];
    d.removedPieces ??= [];
    for (const i of d.items) {
      i.size ??= seedSize(i.id);
      // Pixel icons became cartoon pictures. The demo items have theirs ready; the server remakes the others.
      if (i.icon && !i.icon.url && i.icon.fromId === `ph-${i.id}-0`) i.icon = demoIcon(i.id) ?? i.icon;
    }
    for (const h of d.homes) { addBathAndStairs(h, d.items); addFurniture(h, d.items); }
    keepToday(d);
    return d;
  } catch {
    const db = fresh();
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
    return db;
  }
}

export const db: Db = load();

export function save() {
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

export function reset() {
  Object.assign(db, fresh());
  save();
}

export const findHome = (id: string) => db.homes.find((h) => h.id === id);
export const findItem = (id: string) => db.items.find((i) => i.id === id);

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'audio/m4a': 'm4a', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac',
  'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/wav': 'wav',
};

// Saves a base64 upload and returns its public path under /files.
export function saveUpload(id: string, base64: string, mime: string): string {
  const ext = EXT[mime.split(';')[0]] ?? 'bin';
  const name = `${id}-${Date.now()}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), Buffer.from(base64, 'base64'));
  return `/files/${name}`;
}

export const readUpload = (url: string) => fs.readFileSync(path.join(UPLOAD_DIR, path.basename(url)));
export const dropUpload = (url: string) => fs.rmSync(path.join(UPLOAD_DIR, path.basename(url)), { force: true });
