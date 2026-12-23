// Fall alert routes: events from her pendant, and what each person in her circle sees and answers.
import crypto from 'node:crypto';
import { Router, type Response } from 'express';
import { answerCheck, FALL_ANSWERS, FALL_RESULTS, fallStage, fallView, pressedOk, receiveEvent, recordResult, reviewFall, setFallSettings, FALL_UNANSWERED_MS, PENDANT_EVENTS, type FallAnswer, type FallResult, type FallViewer, type HomeFall, type PendantEventName } from '@kakehashi/shared';

export interface FallDeps {
  all: () => HomeFall[];
  save: () => void;
  keys: Map<string, string>; // device ID -> its key
  simulateFor: string; // the only home where events may be simulated: the example family
  now?: () => number;
}

// PENDANT_KEYS=pendant-001:<key>,pendant-002:<key>
export function pendantKeys(value = ''): Map<string, string> {
  return new Map(value.split(',').map((pair) => pair.trim().split(':')).filter(([device, key]) => device && key?.length >= 16).map(([device, key]) => [device, key]));
}

const digest = (s: string) => crypto.createHash('sha256').update(s).digest();
const VIEWERS: FallViewer[] = ['her', 'family', 'student'];

export function fallRouter({ all, save, keys, simulateFor, now = Date.now }: FallDeps): Router {
  const r = Router();
  const fail = (res: Response, status: number, message: string) => { res.status(status).json({ error: message }); };
  const home = (id: string) => all().find((f) => f.homeId === id);

  // The pendant retries until it gets a 2xx answer, so only a saved event may answer 2xx.
  // Only these fields are read: a device that sent a location or raw motion data would have it dropped here.
  r.post('/api/pendant-events', (req, res) => {
    const device = typeof req.body?.device === 'string' ? req.body.device : '';
    const key = keys.get(device);
    const f = all().find((x) => x.devices.includes(device));
    if (!key || !f || !crypto.timingSafeEqual(digest(key), digest(req.get('X-Pendant-Key') ?? ''))) return fail(res, 401, 'This pendant is not set up.');
    const event = req.body.event as PendantEventName;
    if (!PENDANT_EVENTS.includes(event)) return fail(res, 400, 'Unknown event.');
    const level = Number(req.body.battery);
    const battery = level >= 0 && level <= 100 ? Math.round(level) : level === -1 ? null : undefined; // -1 means not measured
    const { told } = receiveEvent(f, { device, event, battery, simulated: false }, now());
    save();
    res.status(201).json({ ok: true, told });
  });

  r.get('/api/home/:id/fall-alert', (req, res) => {
    const f = home(req.params.id);
    if (!f) return fail(res, 404, 'Home not found.');
    const viewer = req.query.role as FallViewer;
    if (!VIEWERS.includes(viewer)) return fail(res, 400, 'Say who is asking.');
    res.json(fallView(f, viewer, now()));
  });

  // Her page only.
  r.post('/api/home/:id/fall-alert/settings', (req, res) => {
    const f = home(req.params.id);
    if (!f) return fail(res, 404, 'Home not found.');
    if (!setFallSettings(f, { on: req.body?.on, people: req.body?.people })) return fail(res, 400, 'Keep your family or your students.');
    save();
    res.json(fallView(f, 'her', now()));
  });

  r.post('/api/home/:id/fall-alert/check', (req, res) => {
    const f = home(req.params.id);
    if (!f) return fail(res, 404, 'Home not found.');
    if (!answerCheck(f, req.body?.role, now())) return fail(res, 409, 'There is no open alert for you.');
    save();
    res.json(fallView(f, req.body.role, now()));
  });

  r.post('/api/home/:id/fall-alert/result', (req, res) => {
    const f = home(req.params.id);
    if (!f) return fail(res, 404, 'Home not found.');
    const result = req.body?.result as FallResult;
    if (!FALL_RESULTS.includes(result)) return fail(res, 400, 'Say how she is.');
    if (!recordResult(f, req.body?.role, result, now())) return fail(res, 409, 'There is no open alert for you.');
    save();
    res.json(fallView(f, req.body.role, now()));
  });

  r.post('/api/home/:id/fall-alert/ok', (req, res) => {
    const f = home(req.params.id);
    if (!f) return fail(res, 404, 'Home not found.');
    if (!pressedOk(f, now())) return fail(res, 409, 'There is no open alert.');
    save();
    res.json(fallView(f, 'her', now()));
  });

  // Students, on the next visit. The room she names is used on the screen to suggest a fix; it is never sent or kept here.
  r.post('/api/home/:id/fall-alert/review', (req, res) => {
    const f = home(req.params.id);
    if (!f) return fail(res, 404, 'Home not found.');
    const answer = req.body?.answer as FallAnswer;
    if (!FALL_ANSWERS.includes(answer)) return fail(res, 400, 'Say what she told you.');
    if (!reviewFall(f, 'student', String(req.body?.alertId), answer, now())) return fail(res, 409, 'That was already answered.');
    save();
    res.json(fallView(f, 'student', now()));
  });

  // Demo only: act as the pendant, or move a simulated alert on by 3 minutes, for the example family.
  r.post('/api/home/:id/fall-alert/simulate', (req, res) => {
    const f = home(req.params.id);
    if (!f || f.homeId !== simulateFor) return fail(res, 404, 'Only the example family can be simulated.');
    const { action } = req.body ?? {};
    const open = f.alerts.find((a) => !a.closedAt && a.simulated);
    let told = false;
    if (action === 'later') {
      if (!open) return fail(res, 409, 'Simulate a fall first.');
      open.askedAt = new Date(Date.parse(open.askedAt) - FALL_UNANSWERED_MS).toISOString();
      if (open.checking) open.checking.at = new Date(Date.parse(open.checking.at) - FALL_UNANSWERED_MS).toISOString();
    } else if (action === 'clear') {
      f.alerts = f.alerts.filter((a) => !a.simulated);
      f.log = f.log.filter((l) => !l.simulated);
      if (f.pendant?.simulated) delete f.pendant;
    } else if (PENDANT_EVENTS.includes(action)) {
      const device = f.devices[0] ?? 'simulated';
      told = receiveEvent(f, { device, event: action, simulated: true, ...(action === 'status' ? { battery: 15 } : {}) }, now()).told;
    } else return fail(res, 400, 'Unknown event.');
    save();
    const current = f.alerts.find((a) => !a.closedAt);
    res.json({ told, stage: current ? fallStage(current, now()) : null });
  });

  return r;
}
