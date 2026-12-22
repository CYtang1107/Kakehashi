import path from 'node:path';
import fs from 'node:fs';
import 'dotenv/config';
import os from 'node:os';
import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import cors from 'cors';
import { STUDENT_PAY, type PayEntry, type PayKind, type Wallet, JMA_CODES, workerTake, type JobListing, type ServiceRequest, metresBetween, outingIsLive, OUTING_MAX_HOURS, type Home, type Outing, CHOICES, HELP_KINDS, SERVICE_CATALOG, isCleared, fixCost, type ServiceKind, CONDITION_PARTS, FIX_KINDS, HOUSE_STEPS, HOUSE_WISHES, type ConditionPart, type HouseStep, READINESS, WISHES, type ActivityStatus, type ReadinessStep, type Decision, type HandoverStage, type HomeBundle, type Item, type Payment, type PublicStory } from '@kakehashi/shared';
import { db, findHome, findItem, reset, save, saveUpload, UPLOAD_DIR } from './db';
import { HOME_ID, TRACK, plans, stagePoint } from './seed';
import { aiEnabled, estimateWithClaude, offlineEstimate } from './estimate';
import { createCheckout, paymentsMode, readCheckout } from './payments';
import { checkReport } from './pressure';
import { mapPage } from './mapPage';
import { trackPage } from './trackPage';
import { pixelIcon } from './pixelize';
import { jstDate, weatherFor } from './weather';
import { fallRouter, pendantKeys } from './fallAlert';

const PORT = Number(process.env.PORT ?? 4100);
const app = express();
app.use(cors());
app.use(express.json({ limit: '20mb' }));
app.use('/files', express.static(UPLOAD_DIR, { maxAge: '1h' }));

const now = () => new Date().toISOString();
const id = (p: string) => `${p}-${crypto.randomBytes(4).toString('hex')}`;
const STAGES: HandoverStage[] = ['home', 'sorted', 'repair', 'delivered', 'recycler', 'collected'];

function fail(res: Response, status: number, message: string) {
  res.status(status).json({ error: message });
}

// Resale money belongs to the senior. It never reduces the family's fee,
// so nobody gains from her letting things go.
function seniorProceeds(homeId: string) {
  return db.items.filter((i) => i.homeId === homeId).reduce((t, i) => t + (i.proceedsJpy ?? 0), 0);
}

// Items she agrees to let go stay home until the next planned visit, so she can change her mind.
function nextVisitDate(homeId: string) {
  const home = findHome(homeId);
  const today = new Date().toISOString().slice(0, 10);
  return home?.visits.filter((v) => v.status === 'planned' && v.date >= today).map((v) => v.date).sort()[0];
}

function bundle(homeId: string): HomeBundle | null {
  const home = findHome(homeId);
  if (!home) return null;
  return {
    home,
    items: db.items.filter((i) => i.homeId === homeId),
    plans,
    seniorProceedsJpy: seniorProceeds(homeId),
    services: { ai: aiEnabled() ? 'claude' : 'offline', payments: paymentsMode() },
  };
}

const baseUrl = (req: Request) => `${req.protocol}://${req.get('host')}`;

app.get('/api/health', (_req, res) => res.json({ ok: true, ai: aiEnabled() ? 'claude' : 'offline', payments: paymentsMode() }));

app.get('/api/home/:id', (req, res) => {
  const b = bundle(req.params.id);
  if (!b) return fail(res, 404, 'Home not found.');
  res.json(b);
});

app.post('/api/home/:id/proceeds', (req, res) => {
  const home = findHome(req.params.id);
  if (!home) return fail(res, 404, 'Home not found.');
  const choice = req.body?.choice;
  if (!['keep', 'grandchild', 'donate'].includes(choice)) return fail(res, 400, 'Unknown choice.');
  home.proceedsChoice = choice;
  save();
  res.json({ proceedsChoice: choice });
});

app.post('/api/home/:id/consent', (req, res) => {
  const home = findHome(req.params.id);
  if (!home) return fail(res, 404, 'Home not found.');
  home.consent = { recording: Boolean(req.body?.recording), at: now() };
  save();
  res.json(home.consent);
});

app.post('/api/items', async (req, res) => {
  const { homeId, roomId, name, nameJa, photo, estimate } = req.body ?? {};
  const home = findHome(homeId);
  if (!home) return fail(res, 404, 'Home not found.');
  const room = home.rooms.find((r) => r.id === roomId);
  if (!room) return fail(res, 400, 'Choose a room for this item.');
  if (!name || typeof name !== 'string') return fail(res, 400, 'Give the item a name.');
  const itemId = id('item');
  const item: Item = {
    id: itemId, homeId, roomId, name: name.trim().slice(0, 80), nameJa: nameJa?.trim() || undefined,
    glyph: name.trim().slice(0, 1).toUpperCase(), decision: 'open', estimate,
    x: Math.round(room.x + 16 + Math.random() * (room.w - 32)),
    y: Math.round(room.y + 24 + Math.random() * (room.h - 40)),
    journey: [{ at: now(), stage: 'home', by: home.seniorName, note: 'Logged on a visit' }],
    thanks: [],
  };
  if (photo?.base64) {
    item.photoUrl = saveUpload(itemId, photo.base64, photo.mime ?? 'image/jpeg');
    await setIconFrom(item, { id: 'main', url: item.photoUrl }).catch(() => undefined);
  }
  db.items.push(item);
  save();
  res.status(201).json(item);
});

app.patch('/api/items/:id', (req, res) => {
  const item = findItem(req.params.id);
  if (!item) return fail(res, 404, 'Item not found.');
  const { decision, story } = req.body ?? {};
  if (decision !== undefined) {
    if (!CHOICES.includes(decision)) return fail(res, 400, 'Unknown decision.');
    const leaving = decision === 'pass' || decision === 'recycle' || decision === 'family';
    const alreadyLeft = item.journey.some((j) => j.stage !== 'home' && j.stage !== 'sorted');
    if (item.decision !== decision && decision !== 'open') {
      item.journey.push({ at: now(), stage: 'sorted', by: 'Her decision, with the students', note: `Decision: ${decision}` });
    }
    item.holdUntil = leaving && !alreadyLeft ? nextVisitDate(item.homeId) : undefined;
    item.decision = decision as Decision;
  }
  if (typeof story === 'string') { item.story = story.slice(0, 2000); delete item.storyJa; } // a new story replaces the old translation
  save();
  res.json(item);
});

// The family far away can share a wish about an item. It is shown to her; it is never a vote.
app.post('/api/items/:id/wish', (req, res) => {
  const item = findItem(req.params.id);
  if (!item) return fail(res, 404, 'Item not found.');
  const { kind, note } = req.body ?? {};
  if (!WISHES.includes(kind)) return fail(res, 400, 'Unknown wish.');
  const home = findHome(item.homeId);
  item.wish = { kind, from: home?.childName ?? 'Family', note: note ? String(note).slice(0, 300) : undefined, at: now() };
  save();
  res.json(item);
});

app.post('/api/items/:id/audio', (req, res) => {
  const item = findItem(req.params.id);
  if (!item) return fail(res, 404, 'Item not found.');
  const home = findHome(item.homeId);
  if (!home?.consent.recording) return fail(res, 403, 'Recording consent is needed before saving a story recording.');
  const { base64, mime } = req.body ?? {};
  if (!base64) return fail(res, 400, 'No recording received.');
  item.audioUrl = saveUpload(`${item.id}-story`, base64, mime ?? 'audio/m4a');
  save();
  res.json(item);
});

app.post('/api/items/:id/handover', (req, res) => {
  const item = findItem(req.params.id);
  if (!item) return fail(res, 404, 'Item not found.');
  const { stage, by, note } = req.body ?? {};
  if (!STAGES.includes(stage)) return fail(res, 400, 'Unknown handover stage.');
  if (!by) return fail(res, 400, 'Say who received the item.');
  const today = new Date().toISOString().slice(0, 10);
  if (item.holdUntil && today < item.holdUntil) return fail(res, 409, `This item stays at home until ${item.holdUntil}, in case she changes her mind.`);
  const pt = stage === 'delivered' && item.delivery ? item.delivery.to : stagePoint(stage);
  item.journey.push({ at: now(), stage, by: String(by).slice(0, 80), note: note ? String(note).slice(0, 200) : undefined, pt });
  if (stage === 'delivered') delete item.delivery;
  save();
  res.json(item);
});

// Add a photo to an item's album (students). Illustrations are labelled in the app; photos are never public.
app.post('/api/items/:id/photos', async (req, res) => {
  const item = findItem(req.params.id);
  if (!item) return fail(res, 404, 'Item not found.');
  const { base64, mime, kind, caption, by } = req.body ?? {};
  if (!['photo', 'old-photo', 'illustration'].includes(kind)) return fail(res, 400, 'Say what kind of picture this is.');
  if (!base64 || !String(mime ?? '').startsWith('image/')) return fail(res, 400, 'Choose a picture.');
  if (String(base64).length > 12_000_000) return fail(res, 413, 'That picture is too large.');
  const photos = (item.photos ??= []);
  if (photos.length >= 12) return fail(res, 400, 'An item can have up to 12 pictures.');
  const url = saveUpload(item.id, String(base64), String(mime));
  photos.push({ id: id('ph'), url, kind, caption: caption ? String(caption).trim().slice(0, 140) : undefined, by: String(by || 'Student').slice(0, 40), at: now() });
  if (kind === 'photo' && !item.icon) await setIconFrom(item, photos.at(-1)!).catch(() => undefined);
  save();
  res.status(201).json(item);
});

// The item's icon from one of its real photos (or back to the drawn icon with reset).
async function setIconFrom(item: Item, photo: { id: string; url: string }) {
  item.icon = await pixelIcon(fs.readFileSync(path.join(UPLOAD_DIR, path.basename(photo.url))), photo.id);
}
app.post('/api/items/:id/icon', async (req, res) => {
  const item = findItem(req.params.id);
  if (!item) return fail(res, 404, 'Item not found.');
  if (req.body?.reset) { delete item.icon; save(); return res.json(item); }
  const all = [...(item.photoUrl ? [{ id: 'main', url: item.photoUrl, kind: 'photo' }] : []), ...(item.photos ?? [])];
  const photo = all.find((p) => p.id === req.body?.photoId) ?? all.find((p) => p.kind === 'photo');
  if (!photo) return fail(res, 400, 'Add a photo of the item first.');
  if (photo.kind !== 'photo') return fail(res, 400, 'Make the icon from a photo of the item itself.');
  try { await setIconFrom(item, photo); }
  catch { return fail(res, 422, 'Could not read that picture.'); }
  save();
  res.json(item);
});

// Start a delivery to the new owner's area (shown live on the tracking map).
app.post('/api/items/:id/delivery', (req, res) => {
  const item = findItem(req.params.id);
  if (!item) return fail(res, 404, 'Item not found.');
  if (!['pass', 'family'].includes(item.decision)) return fail(res, 409, 'Only an item she chose to pass on can be delivered.');
  const today = new Date().toISOString().slice(0, 10);
  if (item.holdUntil && today < item.holdUntil) return fail(res, 409, `This item stays at home until ${item.holdUntil}, in case she changes her mind.`);
  if (item.journey.some((j) => j.stage === 'delivered')) return fail(res, 409, 'This item has already been delivered.');
  const by = String(req.body?.by ?? '').trim();
  if (!by) return fail(res, 400, 'Say who is carrying it.');
  const minutes = Math.round(Number(req.body?.minutes) || 30);
  const last = [...item.journey].reverse().find((j) => j.pt)?.pt ?? stagePoint('home');
  item.delivery = { by: by.slice(0, 40), from: last, to: TRACK.ownerNishi, startedAt: now(), minutes: Math.min(240, Math.max(5, minutes)) };
  save();
  res.json(item);
});

// Tracking map page for one item (family and students; never linked from the public tag page).
app.get('/track/:itemId', (req, res) => {
  const item = findItem(req.params.itemId);
  if (!item) return res.status(404).send('Item not found.');
  res.type('html').send(trackPage(item, req.query.lang === 'ja' ? 'ja' : 'en'));
});

app.post('/api/estimate', async (req, res) => {
  const { base64, mime, name } = req.body ?? {};
  if (!aiEnabled() || !base64) return res.json(offlineEstimate(name));
  try {
    res.json(await estimateWithClaude(base64, mime ?? 'image/jpeg', name));
  } catch (err) {
    console.warn('AI estimate failed, using offline estimate:', err instanceof Error ? err.message : err);
    res.json({ ...offlineEstimate(name), reason: 'The AI estimate was unavailable, so this is a rough rule-based estimate.' });
  }
});

app.post('/api/checkout', async (req, res) => {
  const { homeId, planId } = req.body ?? {};
  const home = findHome(homeId);
  const plan = plans.find((p) => p.id === planId);
  if (!home || !plan) return fail(res, 400, 'Choose a plan.');
  const amount = plan.priceJpy;
  home.planId = plan.id;
  if (paymentsMode() === 'demo') {
    const payment: Payment = { id: id('pay'), planId: plan.id, amountJpy: amount, status: 'paid', mode: 'demo', at: now() };
    home.payments.unshift(payment);
    save();
    return res.json({ mode: 'demo', payment });
  }
  try {
    const url = await createCheckout({ amountJpy: amount, planName: plan.name, homeId, planId: plan.id, baseUrl: baseUrl(req) });
    save();
    res.json({ mode: 'stripe-test', url });
  } catch (err) {
    fail(res, 502, `Stripe test checkout failed: ${err instanceof Error ? err.message : 'unknown error'}`);
  }
});

const page = (title: string, body: string) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<body style="font-family:system-ui,sans-serif;max-width:420px;margin:15vh auto;padding:0 20px;color:#1d2433"><h1 style="font-size:22px">${title}</h1><p>${body}</p></body>`;

app.get('/payment/success', async (req, res) => {
  const sessionId = String(req.query.session_id ?? '');
  try {
    const s = await readCheckout(sessionId);
    const home = findHome(s.homeId);
    if (s.paid && home && !home.payments.some((p) => p.id === sessionId)) {
      home.payments.unshift({ id: sessionId, planId: s.planId, amountJpy: s.amountJpy, status: 'paid', mode: 'stripe-test', at: now() });
      save();
    }
    res.send(page(s.paid ? 'Payment complete (test mode)' : 'Payment not completed', s.paid ? 'No real money was charged. You can close this page and return to the app.' : 'Return to the app and try again.'));
  } catch {
    res.status(400).send(page('Could not check this payment', 'Return to the app and try again.'));
  }
});

app.get('/payment/cancel', (_req, res) => res.send(page('Payment cancelled', 'Nothing was charged. You can close this page and return to the app.')));

// ---------- Safer home plan: small modifications she agrees to ----------

app.post('/api/home/:id/safety', (req, res) => {
  const home = findHome(req.params.id);
  if (!home) return fail(res, 404, 'Home not found.');
  const { roomId, kind, amount, note } = req.body ?? {};
  const room = home.rooms.find((r) => r.id === roomId);
  if (!room) return fail(res, 400, 'Choose a room.');
  if (!FIX_KINDS.includes(kind)) return fail(res, 400, 'Choose a kind of fix.');
  const qty = Number(amount);
  if (!(qty > 0 && qty <= 50)) return fail(res, 400, 'Enter a length, count or area between 0 and 50.');
  // Place the marker inside the room, spread out so markers do not stack.
  const n = home.safety.filter((f) => f.roomId === room.id).length;
  home.safety.push({
    id: id('fix'), roomId: room.id, kind, amount: Math.round(qty * 10) / 10, status: 'suggested',
    note: note ? String(note).slice(0, 300) : undefined,
    x: Math.round(room.x + 20 + ((n * 37) % Math.max(1, room.w - 40))),
    y: Math.round(room.y + room.h - 20 - ((n * 23) % Math.max(1, room.h - 40))),
  });
  save();
  res.status(201).json(home.safety);
});

app.post('/api/home/:id/safety/:fid', (req, res) => {
  const home = findHome(req.params.id);
  const fix = home?.safety.find((f) => f.id === req.params.fid);
  if (!home || !fix) return fail(res, 404, 'Fix not found.');
  const status = req.body?.status;
  if (!['suggested', 'agreed', 'not-now', 'done'].includes(status)) return fail(res, 400, 'Unknown status.');
  fix.status = status;
  save();
  res.json(home.safety);
});

// ---------- The house's future (家のこれから): her wish, family notes, condition, steps ----------

app.post('/api/home/:id/future/wish', (req, res) => {
  const home = findHome(req.params.id);
  if (!home) return fail(res, 404, 'Home not found.');
  const { wish, words, by } = req.body ?? {};
  if (!HOUSE_WISHES.includes(wish)) return fail(res, 400, 'Choose her wish, or "not decided".');
  Object.assign(home.future, { wish, words: words ? String(words).trim().slice(0, 400) : undefined, wordsJa: undefined, recordedBy: String(by || 'Student').slice(0, 40), recordedAt: now().slice(0, 10) });
  save();
  res.json(home.future);
});

app.post('/api/home/:id/future/note', (req, res) => {
  const home = findHome(req.params.id);
  if (!home) return fail(res, 404, 'Home not found.');
  const note = String(req.body?.note ?? '').trim();
  if (!note) return fail(res, 400, 'Write your note first.');
  home.future.familyNotes.push({ by: String(req.body?.by || home.childName).slice(0, 40), note: note.slice(0, 400), at: now().slice(0, 10) });
  save();
  res.status(201).json(home.future);
});

app.post('/api/home/:id/future/condition', (req, res) => {
  const home = findHome(req.params.id);
  if (!home) return fail(res, 404, 'Home not found.');
  const { part, level, note } = req.body ?? {};
  if (!CONDITION_PARTS.includes(part)) return fail(res, 400, 'Choose a part of the house.');
  if (!['ok', 'watch', 'repair'].includes(level)) return fail(res, 400, 'Choose OK, keep an eye on it, or needs repair.');
  home.future.condition[part as ConditionPart] = { level, note: note ? String(note).trim().slice(0, 200) : undefined, at: now().slice(0, 10) };
  save();
  res.json(home.future);
});

app.post('/api/home/:id/future/step', (req, res) => {
  const home = findHome(req.params.id);
  if (!home) return fail(res, 404, 'Home not found.');
  const { step, done } = req.body ?? {};
  if (!HOUSE_STEPS.includes(step)) return fail(res, 400, 'Unknown step.');
  if (done) home.future.steps[step as HouseStep] = now().slice(0, 10);
  else delete home.future.steps[step as HouseStep];
  save();
  res.json(home.future);
});

// ---------- Student wallet: pay logged with the work, paid to the student's own bank ----------

// Adds a pay entry for a student (by id or name); one visit entry per student per day.
function addPay(home: Home, who: string, kind: PayKind, hours?: number) {
  const s = home.students.find((x) => x.id === who || x.name === who);
  if (!s) return;
  const date = now().slice(0, 10);
  if (kind === 'visit' && home.pay.some((p) => p.studentId === s.id && p.kind === 'visit' && p.date === date)) return;
  const amountJpy = kind === 'call' || kind === 'weather-call' ? STUDENT_PAY.callJpy : Math.round((hours ?? 0) * STUDENT_PAY.hourJpy);
  if (amountJpy <= 0) return;
  home.pay.unshift({ id: id('pay'), studentId: s.id, date, kind, hours, amountJpy, status: 'pending' });
}

function wallet(home: Home, sid: string): Wallet | null {
  const s = home.students.find((x) => x.id === sid);
  if (!s) return null;
  const entries = home.pay.filter((p) => p.studentId === s.id).sort((a, b) => b.date.localeCompare(a.date));
  const month = now().slice(0, 7);
  const sum = (xs: PayEntry[]) => xs.reduce((t, p) => t + p.amountJpy, 0);
  const paidJpy = sum(entries.filter((p) => p.status === 'paid'));
  return {
    student: { id: s.id, name: s.name }, entries,
    monthJpy: sum(entries.filter((p) => p.date.startsWith(month))),
    pendingJpy: sum(entries.filter((p) => p.status === 'pending')),
    paidJpy, goal: s.goal, setAsideJpy: Math.round(paidJpy * (s.goal?.setAsidePct ?? 0) / 100), rates: STUDENT_PAY,
  };
}

app.get('/api/home/:id/students/:sid/wallet', (req, res) => {
  const home = findHome(req.params.id);
  const w = home && wallet(home, req.params.sid);
  if (!w) return fail(res, 404, 'Student not found.');
  res.json(w);
});

app.post('/api/home/:id/students/:sid/goal', (req, res) => {
  const home = findHome(req.params.id);
  const s = home?.students.find((x) => x.id === req.params.sid);
  if (!home || !s) return fail(res, 404, 'Student not found.');
  if (req.body?.clear) { delete s.goal; save(); return res.json(wallet(home, s.id)); }
  const name = String(req.body?.name ?? '').trim().slice(0, 60);
  const targetJpy = Math.round(Number(req.body?.targetJpy));
  const setAsidePct = Math.round(Number(req.body?.setAsidePct));
  if (!name) return fail(res, 400, 'Name your goal.');
  if (!(targetJpy >= 1000 && targetJpy <= 10000000)) return fail(res, 400, 'Set a target between ¥1,000 and ¥10,000,000.');
  if (!(setAsidePct >= 0 && setAsidePct <= 50)) return fail(res, 400, 'Put aside between 0% and 50% of each payment.');
  s.goal = { name, targetJpy, setAsidePct };
  save();
  res.json(wallet(home, s.id));
});

// Demo payday: pending pay is marked as paid to the student's own bank account. No real money moves.
app.post('/api/home/:id/students/:sid/payout', (req, res) => {
  const home = findHome(req.params.id);
  if (!home || !home.students.some((x) => x.id === req.params.sid)) return fail(res, 404, 'Student not found.');
  const at = now().slice(0, 10);
  home.pay.filter((p) => p.studentId === req.params.sid && p.status === 'pending').forEach((p) => { p.status = 'paid'; p.paidAt = at; });
  save();
  res.json(wallet(home, req.params.sid));
});

// ---------- Weather check-in: official warnings for her area, and the call a student makes that day ----------

app.get('/api/home/:id/weather', async (req, res) => {
  const home = findHome(req.params.id);
  if (!home) return fail(res, 404, 'Home not found.');
  res.json(await weatherFor(home));
});

app.post('/api/home/:id/weather/check', async (req, res) => {
  const home = findHome(req.params.id);
  if (!home) return fail(res, 404, 'Home not found.');
  const result = req.body?.result;
  if (!['fine', 'needs-help', 'no-answer'].includes(result)) return fail(res, 400, 'Say how the call went.');
  const status = await weatherFor(home);
  const check = {
    id: id('wx'), date: jstDate(), at: now(), by: String(req.body?.by || 'Student').slice(0, 40), result,
    note: req.body?.note ? String(req.body.note).trim().slice(0, 300) : undefined,
    alerts: status.alerts.map((a) => a.nameJa),
  };
  addPay(home, check.by, 'weather-call');
  home.weather.checks = [check, ...home.weather.checks.filter((c) => !(c.date === check.date && c.result === 'fine' && result === 'fine'))].slice(0, 100);
  save();
  res.status(201).json(await weatherFor(home));
});

// Demo only: simulate a warning so the flow can be shown outside the season. Clearly labelled as a demo in the app.
app.post('/api/home/:id/weather/demo', async (req, res) => {
  const home = findHome(req.params.id);
  if (!home) return fail(res, 404, 'Home not found.');
  const code = req.body?.code;
  if (code !== null && !JMA_CODES[code]) return fail(res, 400, 'Unknown warning code.');
  home.weather.demo = code;
  if (code === null) home.weather.checks = home.weather.checks.filter((c) => c.date !== jstDate());
  save();
  res.json(await weatherFor(home));
});

// ---------- Fall alert: her pendant's events, and her circle's answers ----------

app.use(fallRouter({ all: () => db.fall, save, keys: pendantKeys(process.env.PENDANT_KEYS), simulateFor: HOME_ID }));

// ---------- Outing sharing: live location during an outing, with her consent ----------

// Outings left running end on their own after OUTING_MAX_HOURS; ending deletes the route.
function endOuting(o: Outing, at = now()) {
  o.status = 'ended';
  o.endedAt = at;
  o.minutes = Math.max(1, Math.round((Date.parse(at) - Date.parse(o.startedAt)) / 60000));
  o.trail = [];
  delete o.last;
}
function sweepOutings(home: Home) {
  const t = Date.now();
  home.outings.forEach((o) => { if (o.status === 'live' && !outingIsLive(o, t)) endOuting(o, new Date(Date.parse(o.startedAt) + OUTING_MAX_HOURS * 3600000).toISOString()); });
}

app.post('/api/home/:id/outings', (req, res) => {
  const home = findHome(req.params.id);
  if (!home) return fail(res, 404, 'Home not found.');
  sweepOutings(home);
  const { activityId, by, consent } = req.body ?? {};
  if (consent !== true) return fail(res, 400, 'Ask her first. Location is shared only if she agrees for this outing.');
  const act = home.activities.find((a) => a.id === activityId);
  if (!act || act.status !== 'accepted') return fail(res, 400, 'Choose an activity she said yes to.');
  if (!act.placeId) return fail(res, 400, 'This activity has no place on the map.');
  if (home.outings.some((o) => o.status === 'live')) return fail(res, 409, 'An outing is already being shared. End it first.');
  const at = now();
  const outing: Outing = { id: id('out'), activityId: act.id, placeId: act.placeId, by: String(by || 'Student').slice(0, 40), consentAt: at, startedAt: at, status: 'live', trail: [] };
  home.outings.unshift(outing);
  save();
  res.status(201).json(outing);
});

app.post('/api/home/:id/outings/:oid/fix', (req, res) => {
  const home = findHome(req.params.id);
  const o = home?.outings.find((x) => x.id === req.params.oid);
  if (!home || !o) return fail(res, 404, 'Outing not found.');
  sweepOutings(home);
  if (o.status !== 'live') return fail(res, 409, 'This outing has ended; location is no longer shared.');
  if (o.simulated) return fail(res, 409, 'This is the demo walk.');
  const lat = Number(req.body?.lat), lng = Number(req.body?.lng), accuracy = Number(req.body?.accuracy);
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return fail(res, 400, 'Not a location.');
  const homePt = home.places.find((p) => p.kind === 'home');
  if (homePt && metresBetween(homePt, { lat, lng }) > 30000) return fail(res, 422, 'This location is far from her home, so it was not shared.');
  const fix = { lat, lng, at: now(), ...(accuracy > 0 ? { accuracy: Math.round(accuracy) } : {}) };
  o.last = fix;
  o.trail.push(fix);
  if (o.trail.length > 500) o.trail.splice(0, o.trail.length - 500);
  save();
  res.json({ ok: true });
});

app.post('/api/home/:id/outings/:oid/end', (req, res) => {
  const home = findHome(req.params.id);
  const o = home?.outings.find((x) => x.id === req.params.oid);
  if (!home || !o) return fail(res, 404, 'Outing not found.');
  if (o.status === 'live') {
    endOuting(o);
    if (!o.simulated) addPay(home, o.by, 'outing', Math.max(0.5, Math.round((o.minutes ?? 0) / 30) / 2));
  }
  save();
  res.json(o);
});

// What the map page polls: the live outing, if any (no history is ever served).
app.get('/api/home/:id/outings/live', (req, res) => {
  const home = findHome(req.params.id);
  if (!home) return fail(res, 404, 'Home not found.');
  sweepOutings(home);
  const o = home.outings.find((x) => x.status === 'live');
  if (!o) return res.json({ live: null });
  const act = home.activities.find((a) => a.id === o.activityId);
  const place = home.places.find((p) => p.id === o.placeId);
  res.json({ live: { id: o.id, by: o.by, startedAt: o.startedAt, simulated: Boolean(o.simulated), last: o.last ?? null, trail: o.trail,
    title: act?.title ?? '', titleJa: act?.titleJa ?? '', place: place ? { lat: place.lat, lng: place.lng, nameJa: place.nameJa } : null } });
});

// ---------- Neighbourhood map page (shown in an iframe or WebView) ----------

app.get('/map/:homeId', (req, res) => {
  const home = findHome(req.params.homeId);
  if (!home) return res.status(404).send('Home not found.');
  res.type('html').send(mapPage(home, req.query.lang === 'ja' ? 'ja' : 'en'));
});

// ---------- Public story feed: only stories she agreed to share ----------

function publicStory(item: Item): PublicStory {
  const home = findHome(item.homeId);
  const first = home?.seniorName.split(' ')[0] ?? '';
  const firstJa = home?.seniorNameJa?.split(' ')[1] ?? first;
  const anonymous = item.share?.name !== 'first';
  return {
    id: item.id, name: item.name, nameJa: item.nameJa, year: item.year, glyph: item.glyph, story: item.story, storyJa: item.storyJa,
    audioUrl: item.share?.audio ? item.audioUrl : undefined,
    teller: anonymous ? `Someone in ${home?.town ?? 'Japan'}` : `${first}, ${home?.town ?? ''}`,
    tellerJa: anonymous ? `${home?.townJa ?? ''}の方` : `${firstJa}さん（${home?.townJa ?? ''}）`,
    sharedAt: item.share!.at,
    photos: item.share?.photos ? shareablePhotos(item) : [],
    icon: item.share?.photos ? item.icon : undefined,
    hearts: item.hearts ?? 0,
    ...townPoint(home),
    journey: item.journey.map((j) => ({ stage: j.stage, at: j.at.slice(0, 10) })),
    comments: (item.comments ?? []).filter((c) => c.status === 'shown').map(({ from, message, at }) => ({ from, message, at })),
  };
}
// Pictures that may go on the public feed: only photos of the item itself (no illustrations, never old family photos).
function shareablePhotos(item: Item) {
  const album = item.photos ?? [];
  const all = item.photoUrl && !album.some((p) => p.url === item.photoUrl)
    ? [{ id: 'main', url: item.photoUrl, kind: 'photo' as const, by: '', at: '' }, ...album] : album;
  return all.filter((p) => p.kind === 'photo').map((p) => ({ ...p, by: '' }));
}
// The town on the story globe: her first place, rounded to 0.1 degrees (about 10 km), so the home is never shown.
function townPoint(home: Home | undefined) {
  const p = home?.places.find((x) => x.mine) ?? { lat: 35.68, lng: 139.77 };
  return { lat: Math.round(p.lat * 10) / 10, lng: Math.round(p.lng * 10) / 10 };
}
const sharedItem = (id: string) => db.items.find((i) => i.id === id && i.share && (i.story || i.storyJa));
const CONTACT = /(https?:\/\/|www\.|@[a-z0-9-]+\.|\b\d{2,4}[-\s]?\d{3,4}[-\s]?\d{4}\b|line\s*id)/i;

app.get('/api/stories', (_req, res) => {
  const real = db.items.filter((i) => i.share && (i.story || i.storyJa)).sort((a, b) => b.share!.at.localeCompare(a.share!.at)).map(publicStory);
  res.json([...real, ...db.examples]);
});

app.post('/api/stories/:itemId/comments', (req, res) => {
  if (db.examples.some((x) => x.id === req.params.itemId)) return fail(res, 400, 'This is an example story, so it cannot take messages.');
  const item = sharedItem(req.params.itemId);
  if (!item) return fail(res, 404, 'This story is not shared.');
  const from = String(req.body?.from ?? '').trim().slice(0, 40);
  const message = String(req.body?.message ?? '').trim();
  if (message.length < 2 || message.length > 400) return fail(res, 400, 'Write a short message (up to 400 characters).');
  if (CONTACT.test(message) || CONTACT.test(from)) return fail(res, 400, 'Please leave out links, phone numbers and emails. Messages are only for kind words.');
  (item.comments ??= []).push({ id: id('cm'), from, message, at: now(), status: 'pending' });
  save();
  res.status(201).json({ ok: true, pending: true });
});

app.post('/api/stories/:itemId/heart', (req, res) => {
  const example = db.examples.find((x) => x.id === req.params.itemId);
  if (example) {
    example.hearts = Math.max(0, example.hearts + (req.body?.undo ? -1 : 1));
    save();
    return res.json({ hearts: example.hearts });
  }
  const item = sharedItem(req.params.itemId);
  if (!item) return fail(res, 404, 'This story is not shared.');
  item.hearts = Math.max(0, (item.hearts ?? 0) + (req.body?.undo ? -1 : 1));
  save();
  res.json({ hearts: item.hearts });
});

app.post('/api/items/:id/share', (req, res) => {
  const item = findItem(req.params.id);
  if (!item) return fail(res, 404, 'Item not found.');
  const { share, name, audio, photos } = req.body ?? {};
  if (!share) { delete item.share; save(); return res.json(item); }
  if (!item.story && !item.storyJa) return fail(res, 400, 'Save her story first.');
  if (audio && !item.audioUrl) return fail(res, 400, 'There is no recording to share.');
  item.share = { at: now().slice(0, 10), name: name === 'first' ? 'first' : 'anonymous', audio: Boolean(audio), photos: Boolean(photos) && shareablePhotos(item).length > 0 };
  save();
  res.json(item);
});

app.post('/api/items/:id/comments/:cid', (req, res) => {
  const item = findItem(req.params.id);
  const c = item?.comments?.find((x) => x.id === req.params.cid);
  if (!item || !c) return fail(res, 404, 'Message not found.');
  if (!['shown', 'hidden'].includes(req.body?.status)) return fail(res, 400, 'Show or hide the message.');
  c.status = req.body.status;
  save();
  res.json(item);
});

// ---------- Job board: checked helpers find jobs she (or a student with her) posted, at a set price ----------

const findWorker = (workerId: string) => db.homes.flatMap((h) => h.workers).find((w) => w.id === workerId);
const listing = (home: Home, s: ServiceRequest): JobListing => ({
  homeId: home.id, id: s.id, kind: s.kind, note: s.note, noteJa: s.noteJa, date: s.date ?? '', hours: s.hours,
  priceJpy: s.priceJpy ?? 0, youReceiveJpy: workerTake(s.priceJpy ?? 0), feeJpy: (s.priceJpy ?? 0) - workerTake(s.priceJpy ?? 0),
  area: `${home.town}, near Toyano (area only)`, areaJa: `${home.townJa ?? home.town}・鳥屋野付近（地域のみ）`, postedAt: s.postedAt ?? s.createdAt,
});

// A student posts her request with the price and date agreed with her.
app.post('/api/home/:id/services/:sid/post', (req, res) => {
  const home = findHome(req.params.id);
  const svc = home?.services.find((s) => s.id === req.params.sid);
  if (!home || !svc) return fail(res, 404, 'Request not found.');
  if (svc.status !== 'requested') return fail(res, 409, 'Only a new request can be posted.');
  if (req.body?.agreed !== true) return fail(res, 400, 'Agree the price with her before posting.');
  const price = Math.round(Number(req.body?.priceJpy));
  if (!(price >= 1000 && price <= 300000)) return fail(res, 400, 'Set a price between ¥1,000 and ¥300,000.');
  const date = String(req.body?.date ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail(res, 400, 'Enter a date like 2026-10-20.');
  const hours = Number(req.body?.hours);
  Object.assign(svc, { status: 'open', priceJpy: price, date, hours: hours > 0 && hours <= 8 ? Math.round(hours * 2) / 2 : undefined, postedAt: now().slice(0, 10) });
  save();
  res.json(home.services);
});

// The board itself: only for checked helpers, only jobs that match their skills.
app.get('/api/jobs', (req, res) => {
  const worker = findWorker(String(req.query.workerId ?? ''));
  if (!worker) return fail(res, 404, 'Helper not found.');
  if (!isCleared(worker)) return fail(res, 403, 'Finish your checks (ID, interview, training) to see jobs.');
  const open = db.homes.flatMap((h) => h.services.filter((s) => s.status === 'open' && worker.skills.includes(s.kind)).map((s) => listing(h, s)));
  const mine = db.homes.flatMap((h) => h.services.filter((s) => s.workerId === worker.id && (s.status === 'booked' || s.status === 'done')).map((s) => ({ ...listing(h, s), status: s.status, feedback: s.feedback })));
  const earned = mine.filter((j) => j.status === 'done').reduce((t, j) => t + j.youReceiveJpy, 0);
  res.json({ open, mine, earned });
});

app.post('/api/jobs/:homeId/:sid/accept', (req, res) => {
  const home = findHome(req.params.homeId);
  const svc = home?.services.find((s) => s.id === req.params.sid);
  if (!home || !svc) return fail(res, 404, 'Job not found.');
  const worker = home.workers.find((w) => w.id === req.body?.workerId);
  if (!worker) return fail(res, 404, 'Helper not found.');
  if (!isCleared(worker)) return fail(res, 403, 'Finish your checks before accepting jobs.');
  if (!worker.skills.includes(svc.kind)) return fail(res, 400, 'This job needs a different skill.');
  if (svc.status !== 'open') return fail(res, 409, 'Someone else has already taken this job.');
  Object.assign(svc, { status: 'booked', workerId: worker.id });
  save();
  res.json(listing(home, svc));
});

// ---------- Help at home: she asks, a checked worker is booked, she says how it went ----------

app.post('/api/home/:id/services', (req, res) => {
  const home = findHome(req.params.id);
  if (!home) return fail(res, 404, 'Home not found.');
  const { kind, when, by, note, fixId } = req.body ?? {};
  const fix = fixId ? home.safety.find((f) => f.id === fixId) : undefined;
  if (fixId && !fix) return fail(res, 400, 'Fix not found.');
  if (fix && fix.status !== 'agreed') return fail(res, 400, 'Book a builder only for a fix she agreed to.');
  if (!(HELP_KINDS as string[]).concat(fix ? ['builder'] : []).includes(kind)) return fail(res, 400, 'Choose what kind of help.');
  if (fix && home.services.some((s) => s.fixId === fix.id && s.status !== 'cancelled')) return fail(res, 409, 'A builder is already asked for this fix.');
  const request = {
    id: id('svc'), kind: kind as ServiceKind, when: when === 'next-visit' ? 'next-visit' as const : 'soon' as const,
    by: by === 'student' ? 'student' as const : 'her' as const, note: note ? String(note).trim().slice(0, 300) : undefined,
    fixId: fix?.id, status: 'requested' as const, createdAt: now().slice(0, 10),
  };
  home.services.unshift(request);
  save();
  res.status(201).json(home.services);
});

app.post('/api/home/:id/services/:sid/book', (req, res) => {
  const home = findHome(req.params.id);
  const svc = home?.services.find((s) => s.id === req.params.sid);
  if (!home || !svc) return fail(res, 404, 'Request not found.');
  if (svc.status !== 'requested') return fail(res, 409, 'This request is already booked or closed.');
  const worker = home.workers.find((w) => w.id === req.body?.workerId);
  if (!worker) return fail(res, 400, 'Choose a worker.');
  if (!worker.skills.includes(svc.kind)) return fail(res, 400, `${worker.name} does not do this kind of work.`);
  if (!isCleared(worker)) return fail(res, 403, `${worker.name} has not finished the checks yet, so cannot be booked.`);
  const date = String(req.body?.date ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail(res, 400, 'Enter a date like 2026-10-20.');
  const fix = svc.fixId ? home.safety.find((f) => f.id === svc.fixId) : undefined;
  if (SERVICE_CATALOG[svc.kind].unit === 'hour') {
    const hours = Number(req.body?.hours);
    if (!(hours > 0 && hours <= 8)) return fail(res, 400, 'Enter 0.5 to 8 hours.');
    svc.hours = Math.round(hours * 2) / 2;
    svc.priceJpy = Math.round(svc.hours * SERVICE_CATALOG[svc.kind].priceJpy);
  } else if (fix) {
    svc.priceJpy = fixCost(fix);
  }
  Object.assign(svc, { status: 'booked', workerId: worker.id, date });
  save();
  res.json(home.services);
});

app.post('/api/home/:id/services/:sid/status', (req, res) => {
  const home = findHome(req.params.id);
  const svc = home?.services.find((s) => s.id === req.params.sid);
  if (!home || !svc) return fail(res, 404, 'Request not found.');
  const { status, feedback } = req.body ?? {};
  if (status === 'done') {
    if (svc.status !== 'booked') return fail(res, 409, 'Only a booked job can be marked done.');
    svc.status = 'done';
    if (svc.fixId) { const fix = home.safety.find((f) => f.id === svc.fixId); if (fix) fix.status = 'done'; }
    const worker = home.workers.find((w) => w.id === svc.workerId);
    if (worker) worker.jobs += 1;
  } else if (status === 'cancelled') {
    if (svc.status === 'done') return fail(res, 409, 'This job is already done.');
    svc.status = 'cancelled';
  } else if (feedback) {
    if (svc.status !== 'done') return fail(res, 409, 'Say how it went once the job is done.');
    if (!['good', 'okay', 'not-good'].includes(feedback)) return fail(res, 400, 'Unknown feedback.');
    svc.feedback = feedback;
  } else return fail(res, 400, 'Nothing to change.');
  save();
  res.json(home.services);
});

// ---------- Field notes and the fresh-eyes check ----------

app.post('/api/home/:id/fieldnotes', (req, res) => {
  const home = findHome(req.params.id);
  if (!home) return fail(res, 404, 'Home not found.');
  const { kind, text, by } = req.body ?? {};
  if (!['likes', 'avoid', 'tip'].includes(kind)) return fail(res, 400, 'Choose what kind of note this is.');
  if (!text || !String(text).trim()) return fail(res, 400, 'Write the note first.');
  home.fieldNotes.unshift({ id: id('note'), date: now().slice(0, 10), by: String(by || 'Student').slice(0, 40), kind, text: String(text).trim().slice(0, 300) });
  save();
  res.status(201).json(home.fieldNotes);
});

app.post('/api/report/check', async (req, res) => {
  const text = String(req.body?.text ?? '').trim();
  if (!text) return fail(res, 400, 'Write the report first.');
  res.json(await checkReport(text));
});

// A visit report reaches the family only after it passes the fresh-eyes check.
app.post('/api/home/:id/report', async (req, res) => {
  const home = findHome(req.params.id);
  if (!home) return fail(res, 404, 'Home not found.');
  const text = String(req.body?.text ?? '').trim();
  if (!text) return fail(res, 400, 'Write the report first.');
  if (req.body?.readConfirmed !== true) return fail(res, 400, 'Confirm that you read the report yourself before sending it.');
  const result = await checkReport(text);
  if (!result.ok) return res.status(422).json({ error: 'Some wording could read as pressure. Please reword the flagged phrases.', ...result });
  const today = now().slice(0, 10);
  let visit = home.visits.find((v) => v.date === today);
  if (!visit) {
    visit = { id: id('visit'), date: today, roomId: home.rooms.find((r) => r.status === 'now')?.id ?? home.rooms[0].id, summary: '', status: 'done' };
    home.visits.push(visit);
    home.visits.sort((a, b) => b.date.localeCompare(a.date));
  }
  visit.summary = text.slice(0, 2000);
  delete visit.summaryJa;
  visit.status = 'done';
  visit.checked = result.source;
  visit.readBy = String(req.body?.by || home.students.find((s) => s.role === 'pair')?.name || 'Student').slice(0, 40);
  visit.readAt = now();
  home.students.filter((s) => s.role === 'pair').forEach((s) => addPay(home, s.id, 'visit', STUDENT_PAY.visitHours));
  save();
  res.json(visit);
});

// ---------- Students: evaluation before visiting ----------

app.post('/api/home/:id/students/:sid/step', (req, res) => {
  const home = findHome(req.params.id);
  const student = home?.students.find((s) => s.id === req.params.sid);
  if (!home || !student) return fail(res, 404, 'Student not found.');
  const { step, passed } = req.body ?? {};
  if (!READINESS.includes(step)) return fail(res, 400, 'Unknown step.');
  if (step === 'signoff' && passed && READINESS.some((r) => r !== 'signoff' && !student.passed[r])) {
    return fail(res, 409, 'Every other step must be passed before sign-off.');
  }
  if (passed) student.passed[step as ReadinessStep] = now().slice(0, 10);
  else {
    delete student.passed[step as ReadinessStep];
    delete student.passed.signoff; // un-passing any step withdraws sign-off
  }
  save();
  res.json(student);
});

// ---------- Room photos for the digital 実家 (real captures only) ----------

app.post('/api/home/:id/rooms/:rid/photos', (req, res) => {
  const home = findHome(req.params.id);
  const room = home?.rooms.find((r) => r.id === req.params.rid);
  if (!home || !room) return fail(res, 404, 'Room not found.');
  const { base64, mime } = req.body ?? {};
  if (!base64) return fail(res, 400, 'No photo received.');
  if (room.photos.length >= 12) return fail(res, 400, 'This room already has 12 photos.');
  room.photos.push(saveUpload(`room-${room.id}`, base64, mime ?? 'image/jpeg'));
  room.capturedAt = now().slice(0, 10);
  save();
  res.json(room);
});

// ---------- From home to community: local activities ----------

app.post('/api/home/:id/activities/:aid', (req, res) => {
  const home = findHome(req.params.id);
  const act = home?.activities.find((a) => a.id === req.params.aid);
  if (!home || !act) return fail(res, 404, 'Activity not found.');
  const status = req.body?.status as ActivityStatus;
  if (!['suggested', 'proposed', 'accepted', 'not-now', 'attended'].includes(status)) return fail(res, 400, 'Unknown status.');
  act.status = status;
  if (status === 'accepted' && !act.companion) act.companion = home.students.find((s) => s.role === 'pair')?.name;
  save();
  res.json(act);
});

// ---------- Her touchpoints between visits ----------

// Gathers this month's stories and thank-yous into a draft letter (or returns the existing one).
app.post('/api/home/:id/letters', (req, res) => {
  const home = findHome(req.params.id);
  if (!home) return fail(res, 404, 'Home not found.');
  const month = String(req.body?.month ?? new Date().toISOString().slice(0, 7));
  let letter = home.letters.find((l) => l.month === month);
  if (!letter) {
    const inMonth = (iso?: string) => Boolean(iso && iso.slice(0, 7) === month);
    const itemIds = db.items
      .filter((i) => i.homeId === home.id && (i.story || i.audioUrl) && (i.journey.some((j) => inMonth(j.at)) || i.thanks.some((t) => inMonth(t.at))))
      .map((i) => i.id);
    letter = { id: `l-${month}`, month, itemIds, note: String(req.body?.note ?? ''), status: 'draft' };
    home.letters.unshift(letter);
  } else if (typeof req.body?.note === 'string') {
    letter.note = req.body.note.slice(0, 600);
    delete letter.noteJa;
  }
  save();
  res.json(letter);
});

app.post('/api/letters/:id/status', (req, res) => {
  const home = db.homes.find((h) => h.letters.some((l) => l.id === req.params.id));
  const letter = home?.letters.find((l) => l.id === req.params.id);
  if (!letter) return fail(res, 404, 'Letter not found.');
  const status = req.body?.status;
  if (!['draft', 'printed', 'mailed'].includes(status)) return fail(res, 400, 'Unknown status.');
  if (status === 'printed') {
    if (req.body?.readConfirmed !== true) return fail(res, 400, 'Confirm that you read the whole letter before printing it.');
    letter.readBy = String(req.body?.by || 'Student').slice(0, 40);
    letter.readAt = now();
  }
  letter.status = status;
  if (status === 'mailed') letter.mailedAt = now().slice(0, 10);
  save();
  res.json(letter);
});

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

// Printable A4 letter in large type, for posting to her.
app.get('/letters/:id', (req, res) => {
  const home = db.homes.find((h) => h.letters.some((l) => l.id === req.params.id));
  const letter = home?.letters.find((l) => l.id === req.params.id);
  if (!home || !letter) return res.status(404).send(page('Letter not found', 'Check the link in the app.'));
  const [y, m] = letter.month.split('-').map(Number);
  const first = home.seniorNameJa?.split(' ')[1] ?? home.seniorName.split(' ')[0];
  const items = letter.itemIds.map((iid) => findItem(iid)).filter(Boolean) as Item[];
  const blocks = items.map((it) => {
    const photo = it.photoUrl ? `<img src="${it.photoUrl}" alt="">` : `<div class="glyph">${esc(it.glyph)}</div>`;
    const thanks = it.thanks.filter((t) => t.at.slice(0, 7) === letter.month)
      .map((t) => `<p class="thanks">${esc(t.from)}さんより：「${esc(t.message)}」</p>`).join('');
    return `<section>${photo}<div><h2>${esc(it.nameJa ?? it.name)}<span>${esc(it.name)}</span></h2>${it.story || it.storyJa ? `<p class="story">「${esc(it.storyJa ?? it.story ?? '')}」</p>` : ''}${thanks}</div></section>`;
  }).join('');
  res.send(`<!doctype html><html lang="ja"><meta charset="utf-8"><title>思い出だより ${y}年${m}月</title>
<style>
@page { size: A4; margin: 18mm; }
body { font-family: "Hiragino Mincho ProN", "Yu Mincho", serif; color: #1d2433; background: #fbfaf7; font-size: 20px; line-height: 1.8; max-width: 760px; margin: 0 auto; padding: 32px; }
header { border-bottom: 3px solid #2b4c7e; padding-bottom: 12px; margin-bottom: 24px; }
h1 { font-size: 40px; margin: 0; letter-spacing: 0.1em; } header p { margin: 4px 0 0; font-size: 22px; }
section { display: grid; grid-template-columns: 140px 1fr; gap: 20px; padding: 18px 0; border-bottom: 1px solid #d9d7cf; break-inside: avoid; }
section img { width: 140px; height: 140px; object-fit: cover; border-radius: 10px; }
.glyph { width: 140px; height: 140px; border-radius: 10px; background: #e3e9f3; display: grid; place-items: center; font-size: 64px; }
h2 { font-size: 26px; margin: 0; } h2 span { font-size: 16px; color: #5b6273; margin-left: 12px; font-family: system-ui, sans-serif; }
.story { margin: 8px 0; } .thanks { margin: 8px 0; color: #4f6b3a; }
.note { background: #e3e9f3; padding: 18px 22px; border-radius: 10px; margin-top: 24px; }
footer { margin-top: 24px; font-size: 18px; color: #5b6273; }
@media print { body { background: #fff; padding: 0; } }
</style>
<header><h1>思い出だより</h1><p>${y}年${m}月　${esc(first)}さんへ</p></header>
${blocks || '<p>今月は、お茶とお話の時間でした。</p>'}
<div class="note"><p>${esc(letter.noteJa || letter.note || 'またお会いできるのを楽しみにしています。')}</p><p>${home.students.filter((s) => s.role === 'pair').map((s) => esc(s.name)).join('・')}より</p></div>
<footer>次の訪問：${esc(home.visits.find((v) => v.status === 'planned')?.date ?? '')}　お電話：${esc(home.calls.find((c) => c.status === 'planned')?.date ?? '')}</footer>
</html>`);
});

// Phone calls between visits: plan one, or log one that happened.
app.post('/api/home/:id/calls', (req, res) => {
  const home = findHome(req.params.id);
  if (!home) return fail(res, 404, 'Home not found.');
  const { date, by, minutes, mood, note, followUp } = req.body ?? {};
  if (mood !== undefined && !['good', 'okay', 'low'].includes(mood)) return fail(res, 400, 'Unknown mood.');
  const planned = home.calls.find((c) => c.status === 'planned');
  const call = planned ?? { id: id('call'), date: String(date ?? now().slice(0, 10)), by: String(by ?? home.students[0].name), status: 'planned' as const };
  Object.assign(call, {
    status: 'done' as const,
    date: String(date ?? call.date),
    minutes: Number(minutes) || undefined,
    mood,
    note: note ? String(note).slice(0, 500) : undefined,
    followUp: Boolean(followUp),
  });
  if (!planned) home.calls.unshift(call);
  addPay(home, call.by, 'call');
  // Book the next call two weeks after the next visit.
  const next = home.visits.find((v) => v.status === 'planned');
  if (next && !home.calls.some((c) => c.status === 'planned')) {
    const d = new Date(`${next.date}T12:00:00`);
    d.setDate(d.getDate() + 14);
    home.calls.push({ id: id('call'), date: d.toISOString().slice(0, 10), by: call.by, status: 'planned' });
  }
  save();
  res.json(home.calls);
});

app.post('/api/reset', (_req, res) => {
  reset();
  res.json({ ok: true });
});

// Hosted demo: the built web app (npm run build:web) is served from the same address as the API.
const WEB_DIR = path.resolve(__dirname, '..', '..', 'mobile', 'dist');
if (fs.existsSync(path.join(WEB_DIR, 'index.html'))) {
  app.use(express.static(WEB_DIR, { maxAge: '1h', index: false }));
  app.get(/^\/(?!api\/|files\/|map\/|track\/|letters\/).*/, (_req, res) => res.sendFile(path.join(WEB_DIR, 'index.html')));
}

function lanIp() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) return a.address;
  }
  return 'localhost';
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`KAKEHASHI server  http://${lanIp()}:${PORT}`);
  console.log(`AI estimates: ${aiEnabled() ? 'Claude' : 'offline (set ANTHROPIC_API_KEY to enable)'}`);
  console.log(`Payments: ${paymentsMode() === 'stripe-test' ? 'Stripe test mode' : 'demo mode (set a sk_test_ key to enable Stripe)'}`);
});
