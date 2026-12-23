// ---------- Fall alert (転倒のお知らせ) ----------
// Her pendant senses a possible fall, or she holds its button for help, and the people she chose are asked to check
// on her. People decide everything after that: nothing here calls her or 119. An alert aid, not a medical device.
import type { CheckResult2, FixKind, SafetyFix } from './index';

export type PendantEventName = 'possible_fall' | 'sos' | 'cancelled' | 'status';
export const PENDANT_EVENTS: PendantEventName[] = ['possible_fall', 'sos', 'cancelled', 'status'];
// The neighbour has no login: the app shows the name and asks family or students to phone them.
export type CircleRole = 'family' | 'students' | 'neighbour';
export const CIRCLE_ROLES: CircleRole[] = ['family', 'students', 'neighbour'];
export type FallViewer = 'her' | 'family' | 'student';
export type FallResult = CheckResult2 | 'with-her';
export const FALL_RESULTS: FallResult[] = ['fine', 'needs-help', 'no-answer', 'with-her'];
// asked: just now. unanswered: 3 minutes and nobody tapped. overdue: someone is checking but has gone quiet.
// decide: she needs help or did not answer, so a person decides about 119.
export type FallStage = 'asked' | 'unanswered' | 'checking' | 'overdue' | 'decide' | 'closed';

// What came of asking her about it on the next visit. Where it happened is not kept.
export type FallAnswer = 'talked' | 'not-a-fall' | 'rather-not';
export const FALL_ANSWERS: FallAnswer[] = ['talked', 'not-a-fall', 'rather-not'];

const MIN = 60_000;
export const FALL_RETRY_MS = MIN; // the pendant resends every 10 s until the server answers
export const FALL_UNANSWERED_MS = 3 * MIN;
export const FALL_OVERDUE_MS = 10 * MIN;
export const FALL_SHOW_CLOSED_MS = 30 * MIN;
export const PENDANT_OFFLINE_MS = 75 * MIN; // two missed 30-minute status pings, with some slack
export const PENDANT_LOW_BATTERY = 20;

export interface FallAlert {
  id: string;
  kind: 'possible_fall' | 'sos';
  askedAt: string; // when her circle was last asked; a later alert asks again
  lastEventAt: string;
  told: CircleRole[];
  simulated: boolean;
  checking?: { by: CircleRole; at: string };
  result?: { by: CircleRole; at: string; result: FallResult };
  okAt?: string; // she pressed "I'm OK" on her own screen
  closedAt?: string;
  review?: { at: string; answer: FallAnswer };
}
export interface PendantLog { at: string; device: string; event: PendantEventName; told: boolean; simulated: boolean; battery?: number }
export interface HomeFall {
  homeId: string;
  devices: string[];
  on: boolean;
  people: Record<CircleRole, boolean>;
  alerts: FallAlert[]; // newest first
  log: PendantLog[]; // newest first, for tuning only; includes the alarms she cancelled, so it never leaves the server
  pendant?: { lastSeenAt: string; battery?: number; simulated: boolean };
}
export interface PendantStatus { lastSeenAt?: string; battery?: number; offline: boolean; low: boolean; simulated: boolean }
export interface FallView {
  on?: boolean; // hers only
  people?: Record<CircleRole, boolean>; // hers only
  tellsYou?: boolean; // family and students: would a possible fall reach them now?
  connected: boolean; // has any pendant been heard from? Without one, "on" protects nobody
  alert: (Omit<FallAlert, 'lastEventAt' | 'review'> & { stage: FallStage }) | null;
  pendant?: PendantStatus; // students only
  review?: { alertId: string; kind: FallAlert['kind']; at: string; afterDark: boolean; simulated: boolean }; // students only: a question for the next visit
}

export const newFall = (homeId: string, devices: string[]): HomeFall =>
  ({ homeId, devices, on: true, people: { family: true, students: true, neighbour: true }, alerts: [], log: [] });

const iso = (ms: number) => new Date(ms).toISOString();
const roleOf = (viewer: FallViewer): CircleRole | null => (viewer === 'family' ? 'family' : viewer === 'student' ? 'students' : null);
const openAlert = (f: HomeFall) => f.alerts.find((a) => !a.closedAt);

export function fallStage(a: FallAlert, nowMs: number): FallStage {
  if (a.closedAt) return 'closed';
  if (a.result) return 'decide';
  if (a.checking) return nowMs - Date.parse(a.checking.at) >= FALL_OVERDUE_MS ? 'overdue' : 'checking';
  return !a.okAt && nowMs - Date.parse(a.askedAt) >= FALL_UNANSWERED_MS ? 'unanswered' : 'asked';
}

// Changes f. `told` says whether her circle was asked. A battery of null means the pendant could not measure it.
export function receiveEvent(f: HomeFall, e: { device: string; event: PendantEventName; battery?: number | null; simulated: boolean }, nowMs: number): { told: boolean } {
  const at = iso(nowMs);
  // A simulated ping never hides what the real pendant last said.
  if (!e.simulated || !f.pendant || f.pendant.simulated) f.pendant = { lastSeenAt: at, battery: e.battery === null ? undefined : e.battery ?? f.pendant?.battery, simulated: e.simulated };
  if (e.event === 'status') return { told: false };

  const told = e.event !== 'cancelled' && passOn(f, e.event, e.simulated, nowMs);
  f.log = [{ at, device: e.device, event: e.event, told, simulated: e.simulated, ...(e.battery == null ? {} : { battery: e.battery }) }, ...f.log].slice(0, 200);
  return { told };
}

function passOn(f: HomeFall, kind: FallAlert['kind'], simulated: boolean, nowMs: number): boolean {
  // Her switch covers possible falls. SOS always goes through: she asked for help herself.
  if (!f.on && kind !== 'sos') return false;
  const at = iso(nowMs);
  let open = openAlert(f);
  if (open && simulated && !open.simulated) return false;
  if (open?.simulated && !simulated) { open.closedAt = at; open = undefined; }
  if (!open) {
    f.alerts = [{ id: `fall-${nowMs.toString(36)}`, kind, askedAt: at, lastEventAt: at, told: CIRCLE_ROLES.filter((r) => f.people[r]), simulated }, ...f.alerts].slice(0, 50);
    return true;
  }
  const retry = nowMs - Date.parse(open.lastEventAt) < FALL_RETRY_MS;
  if (kind === 'sos') open.kind = 'sos';
  open.lastEventAt = at;
  if (!retry) {
    open.askedAt = at;
    delete open.checking;
    delete open.result;
    delete open.okAt;
  }
  return true;
}

// The first person to tap has it, until they go quiet or say she needs more help.
export function answerCheck(f: HomeFall, viewer: FallViewer, nowMs: number): boolean {
  const a = openAlert(f), by = roleOf(viewer);
  if (!a || !by || !a.told.includes(by)) return false;
  if (fallStage(a, nowMs) !== 'checking') a.checking = { by, at: iso(nowMs) };
  return true;
}

export function recordResult(f: HomeFall, viewer: FallViewer, result: FallResult, nowMs: number): boolean {
  const a = openAlert(f), by = roleOf(viewer);
  if (!a || !by || !a.told.includes(by) || !a.checking) return false;
  a.result = { by, at: iso(nowMs), result };
  if (result === 'fine' || result === 'with-her') a.closedAt = iso(nowMs);
  return true;
}

export function pressedOk(f: HomeFall, nowMs: number): boolean {
  const a = openAlert(f);
  if (!a) return false;
  a.okAt = iso(nowMs);
  return true;
}

// At least one of family and students stays ticked: they are the only ones who can see an alert in the app.
export function setFallSettings(f: HomeFall, next: { on?: boolean; people?: Partial<Record<CircleRole, boolean>> }): boolean {
  const people = { ...f.people };
  for (const r of CIRCLE_ROLES) if (typeof next.people?.[r] === 'boolean') people[r] = next.people[r]!;
  if (!people.family && !people.students) return false;
  f.people = people;
  if (typeof next.on === 'boolean') f.on = next.on;
  return true;
}

// What one person may see. Cancelled alarms are in nobody's view.
export function fallView(f: HomeFall, viewer: FallViewer, nowMs: number): FallView {
  const role = roleOf(viewer);
  const latest = openAlert(f) ?? f.alerts[0];
  const show = latest && (role ? latest.told.includes(role) && (!latest.closedAt || nowMs - Date.parse(latest.closedAt) < FALL_SHOW_CLOSED_MS) : !latest.closedAt);
  let alert: FallView['alert'] = null;
  if (show) {
    const { lastEventAt: _, review: __, ...rest } = latest;
    alert = { ...rest, stage: fallStage(latest, nowMs) };
    if (!role) delete alert.result; // what others said about her is not put on her screen
  }
  const connected = Boolean(f.pendant);
  if (!role) return { on: f.on, people: f.people, connected, alert };
  return { connected, tellsYou: f.on && f.people[role], alert, ...(viewer === 'student' ? { pendant: pendantStatus(f, nowMs), review: toReview(f) } : {}) };
}

// ---------- After a fall: a safer home ----------
// On the next visit the students ask her, once, where it happened, and she decides whether anything should change.

const needsReview = (a: FallAlert) => Boolean(a.closedAt && a.result && !a.review && a.told.includes('students'));
function toReview(f: HomeFall): FallView['review'] {
  const a = f.alerts.find(needsReview);
  return a && { alertId: a.id, kind: a.kind, at: a.askedAt, afterDark: isAfterDark(a.askedAt), simulated: a.simulated };
}

export function reviewFall(f: HomeFall, viewer: FallViewer, alertId: string, answer: FallAnswer, nowMs: number): boolean {
  const a = f.alerts.find((x) => x.id === alertId);
  if (viewer !== 'student' || !a || !needsReview(a)) return false;
  a.review = { at: iso(nowMs), answer };
  return true;
}

// Evening to early morning in Japan (UTC+9), when a night light helps most.
export const isAfterDark = (at: string) => { const h = (new Date(at).getUTCHours() + 9) % 24; return h >= 17 || h < 6; };

const ROOM_IDEAS: Record<string, FixKind[]> = {
  living: ['handrail', 'step', 'light'],
  kitchen: ['nonslip', 'handrail', 'light'],
  washitsu: ['step', 'handrail', 'light'],
  bedroom: ['handrail', 'light', 'step'],
  storage: ['light', 'step', 'handrail'],
  bath: ['handrail', 'nonslip', 'step', 'door'], // no floor light: it is a wet room
  stairs: ['handrail', 'light', 'nonslip'],
};

// Work already in her plan for that room comes first: a handrail she agreed to but nobody fitted matters more than a new idea.
export function fallFixes(safety: SafetyFix[], roomId: string, afterDark: boolean): { waiting: SafetyFix[]; ideas: FixKind[] } {
  const here = safety.filter((x) => x.roomId === roomId);
  const ideas = ROOM_IDEAS[roomId] ?? ['handrail', 'light', 'nonslip'];
  const ordered = afterDark && ideas.includes('light') ? (['light', ...ideas.filter((k) => k !== 'light')] as FixKind[]) : ideas;
  return { waiting: here.filter((x) => x.status !== 'done'), ideas: ordered.filter((k) => !here.some((x) => x.kind === k)).slice(0, 3) };
}

function pendantStatus(f: HomeFall, nowMs: number): PendantStatus {
  const p = f.pendant;
  return {
    ...(p ? { lastSeenAt: p.lastSeenAt, battery: p.battery } : {}),
    offline: Boolean(p) && nowMs - Date.parse(p!.lastSeenAt) >= PENDANT_OFFLINE_MS,
    low: p?.battery !== undefined && p.battery <= PENDANT_LOW_BATTERY,
    simulated: Boolean(p?.simulated),
  };
}
