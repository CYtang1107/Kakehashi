import { Platform } from 'react-native';
import Constants from 'expo-constants';
import type { Piece, PieceKind, Turn, ItemFrame, ItemSize, KeptAt, TouchUp, CircleRole, FallAnswer, FallResult, FallStage, FallView, FallViewer, PhotoKind, Wallet, CheckResult2, WeatherStatus, JobListing, Outing, PublicStory, ServiceFeedback, ServiceKind, ServiceRequest, ConditionLevel, ConditionPart, HouseFuture, HouseStep, HouseWish, FixKind, FixStatus, SafetyFix, CheckResult, FieldNote, FieldNoteKind, Visit, ActivityStatus, CommunityActivity, ReadinessStep, Room, Student, Call, CallMood, CheckoutResult, Decision, Estimate, HandoverStage, HomeBundle, Home, Item, Letter, WishKind } from '@kakehashi/shared';

const PORT = 4100;

// Finds the server: an explicit EXPO_PUBLIC_API_URL wins, then the machine that serves the app.
function resolveBase(): string {
  const env = process.env.EXPO_PUBLIC_API_URL;
  // 'same-origin': the hosted build, where the server also serves this app.
  if (env === 'same-origin' && typeof window !== 'undefined') return window.location.origin;
  if (env) return env.replace(/\/$/, '');
  if (Platform.OS === 'web' && typeof window !== 'undefined') return `${window.location.protocol}//${window.location.hostname}:${PORT}`;
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host ?? 'localhost'}:${PORT}`;
}

export const API_BASE = resolveBase();
export const fileUrl = (path?: string) => (path ? `${API_BASE}${path}` : undefined);
export const letterUrl = (letterId: string) => `${API_BASE}/letters/${letterId}`;

async function call<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: init?.method ?? 'GET',
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error((data as { error?: string }).error ?? `Request failed (${res.status})`), { status: res.status });
  return data as T;
}

// A cartoon picture and where it sits on the photo it came from (shares of the photo, 0 to 1).
export interface CartoonResult { image: string; w: number; h: number; at: ItemFrame }

// The furniture after a change, and the items, since the things kept in it go with it.
interface Arranged { furniture: Piece[]; items: Item[]; id?: string }

export const api = {
  home: (id: string) => call<HomeBundle>(`/api/home/${id}`),
  consent: (homeId: string, recording: boolean) => call(`/api/home/${homeId}/consent`, { method: 'POST', body: { recording } }),
  wish: (itemId: string, kind: WishKind, note?: string) => call<Item>(`/api/items/${itemId}/wish`, { method: 'POST', body: { kind, note } }),
  proceeds: (homeId: string, choice: Home['proceedsChoice']) => call(`/api/home/${homeId}/proceeds`, { method: 'POST', body: { choice } }),
  update: (itemId: string, body: { decision?: Decision; story?: string }) => call<Item>(`/api/items/${itemId}`, { method: 'PATCH', body }),
  // The scan: a cartoon picture of what is inside the frame. The server saves nothing.
  cartoon: (body: ({ photo: { base64: string; mime: string } } | { itemId: string; photoId: string }) & { frame: ItemFrame; touches?: TouchUp[] }) => call<CartoonResult>('/api/cartoon', { method: 'POST', body }),
  addItem: (body: { homeId: string; roomId: string; x?: number; y?: number; kept?: KeptAt; size?: ItemSize; name: string; photo?: { base64: string; mime: string }; photoOk?: boolean; frame?: ItemFrame; touches?: TouchUp[]; estimate?: Estimate }) =>
    call<Item>('/api/items', { method: 'POST', body }),
  itemDetails: (itemId: string, body: { name?: string; nameJa?: string; roomId?: string; x?: number; y?: number; kept?: KeptAt; size?: ItemSize }) => call<Item>(`/api/items/${itemId}/details`, { method: 'POST', body }),
  removeItem: (itemId: string) => call<{ id: string }>(`/api/items/${itemId}`, { method: 'DELETE' }),
  restoreItem: (itemId: string) => call<Item>(`/api/items/${itemId}/restore`, { method: 'POST' }),
  addFurniture: (homeId: string, body: { kind: PieceKind; roomId: string }) => call<Arranged>(`/api/home/${homeId}/furniture`, { method: 'POST', body }),
  changeFurniture: (homeId: string, pieceId: string, body: { roomId?: string; x?: number; y?: number; turn?: Turn; name?: string }) => call<Arranged>(`/api/home/${homeId}/furniture/${pieceId}`, { method: 'POST', body }),
  removeFurniture: (homeId: string, pieceId: string) => call<Arranged>(`/api/home/${homeId}/furniture/${pieceId}`, { method: 'DELETE' }),
  restoreFurniture: (homeId: string, pieceId: string) => call<Arranged>(`/api/home/${homeId}/furniture/${pieceId}/restore`, { method: 'POST' }),
  audio: (itemId: string, base64: string, mime: string) => call<Item>(`/api/items/${itemId}/audio`, { method: 'POST', body: { base64, mime } }),
  tag: (itemId: string) => call<Item>(`/api/items/${itemId}/tag`, { method: 'POST' }),
  handover: (itemId: string, stage: HandoverStage, by: string, note?: string) =>
    call<Item>(`/api/items/${itemId}/handover`, { method: 'POST', body: { stage, by, note } }),
  estimate: (body: { base64?: string; mime?: string; name?: string }) => call<Estimate>('/api/estimate', { method: 'POST', body }),
  addFix: (homeId: string, body: { roomId: string; kind: FixKind; amount: number; note?: string }) =>
    call<SafetyFix[]>(`/api/home/${homeId}/safety`, { method: 'POST', body }),
  fixStatus: (homeId: string, fixId: string, status: FixStatus) =>
    call<SafetyFix[]>(`/api/home/${homeId}/safety/${fixId}`, { method: 'POST', body: { status } }),
  houseWish: (homeId: string, wish: HouseWish, words: string, by: string) =>
    call<HouseFuture>(`/api/home/${homeId}/future/wish`, { method: 'POST', body: { wish, words, by } }),
  houseNote: (homeId: string, note: string, by: string) => call<HouseFuture>(`/api/home/${homeId}/future/note`, { method: 'POST', body: { note, by } }),
  houseCondition: (homeId: string, part: ConditionPart, level: ConditionLevel) =>
    call<HouseFuture>(`/api/home/${homeId}/future/condition`, { method: 'POST', body: { part, level } }),
  houseStep: (homeId: string, step: HouseStep, done: boolean) => call<HouseFuture>(`/api/home/${homeId}/future/step`, { method: 'POST', body: { step, done } }),
  stories: () => call<PublicStory[]>('/api/stories'),
  storyComment: (itemId: string, from: string, message: string) => call(`/api/stories/${itemId}/comments`, { method: 'POST', body: { from, message } }),
  storyHeart: (itemId: string, undo: boolean) => call<{ hearts: number }>(`/api/stories/${itemId}/heart`, { method: 'POST', body: { undo } }),
  shareStory: (itemId: string, body: { share: boolean; name?: 'first' | 'anonymous'; audio?: boolean; photos?: boolean }) => call<Item>(`/api/items/${itemId}/share`, { method: 'POST', body }),
  moderate: (itemId: string, commentId: string, status: 'shown' | 'hidden') => call<Item>(`/api/items/${itemId}/comments/${commentId}`, { method: 'POST', body: { status } }),
  startDelivery: (itemId: string, by: string, minutes?: number) => call<Item>(`/api/items/${itemId}/delivery`, { method: 'POST', body: { by, minutes } }),
  startOuting: (homeId: string, activityId: string, by: string) => call<Outing>(`/api/home/${homeId}/outings`, { method: 'POST', body: { activityId, by, consent: true } }),
  outingFix: (homeId: string, outingId: string, lat: number, lng: number, accuracy?: number) =>
    call(`/api/home/${homeId}/outings/${outingId}/fix`, { method: 'POST', body: { lat, lng, accuracy } }),
  endOuting: (homeId: string, outingId: string) => call<Outing>(`/api/home/${homeId}/outings/${outingId}/end`, { method: 'POST' }),
  postJob: (homeId: string, sid: string, body: { priceJpy: number; date: string; hours?: number; agreed: boolean }) =>
    call<ServiceRequest[]>(`/api/home/${homeId}/services/${sid}/post`, { method: 'POST', body }),
  jobs: (workerId: string) => call<{ open: JobListing[]; mine: (JobListing & { status: string; feedback?: string })[]; earned: number }>(`/api/jobs?workerId=${encodeURIComponent(workerId)}`),
  acceptJob: (homeId: string, sid: string, workerId: string) => call<JobListing>(`/api/jobs/${homeId}/${sid}/accept`, { method: 'POST', body: { workerId } }),
  weather: (homeId: string) => call<WeatherStatus>(`/api/home/${homeId}/weather`),
  weatherCheck: (homeId: string, result: CheckResult2, by: string, note?: string) =>
    call<WeatherStatus>(`/api/home/${homeId}/weather/check`, { method: 'POST', body: { result, by, note } }),
  weatherDemo: (homeId: string, code: string | null) => call<WeatherStatus>(`/api/home/${homeId}/weather/demo`, { method: 'POST', body: { code } }),
  fallAlert: (homeId: string, role: FallViewer) => call<FallView>(`/api/home/${homeId}/fall-alert?role=${role}`),
  fallSettings: (homeId: string, body: { on?: boolean; people?: Partial<Record<CircleRole, boolean>> }) => call<FallView>(`/api/home/${homeId}/fall-alert/settings`, { method: 'POST', body }),
  fallCheck: (homeId: string, role: FallViewer) => call<FallView>(`/api/home/${homeId}/fall-alert/check`, { method: 'POST', body: { role } }),
  fallResult: (homeId: string, role: FallViewer, result: FallResult) => call<FallView>(`/api/home/${homeId}/fall-alert/result`, { method: 'POST', body: { role, result } }),
  fallOk: (homeId: string) => call<FallView>(`/api/home/${homeId}/fall-alert/ok`, { method: 'POST' }),
  fallReview: (homeId: string, alertId: string, answer: FallAnswer) => call<FallView>(`/api/home/${homeId}/fall-alert/review`, { method: 'POST', body: { alertId, answer } }),
  fallSimulate: (homeId: string, action: string) => call<{ told: boolean; stage: FallStage | null }>(`/api/home/${homeId}/fall-alert/simulate`, { method: 'POST', body: { action } }),
  wallet: (homeId: string, sid: string) => call<Wallet>(`/api/home/${homeId}/students/${sid}/wallet`),
  setGoal: (homeId: string, sid: string, body: { name?: string; targetJpy?: number; setAsidePct?: number; clear?: boolean }) =>
    call<Wallet>(`/api/home/${homeId}/students/${sid}/goal`, { method: 'POST', body }),
  payout: (homeId: string, sid: string) => call<Wallet>(`/api/home/${homeId}/students/${sid}/payout`, { method: 'POST' }),
  addPhoto: (itemId: string, body: { base64: string; mime: string; kind: PhotoKind; caption?: string; by: string; photoOk?: boolean }) => call<Item>(`/api/items/${itemId}/photos`, { method: 'POST', body }),
  setIcon: (itemId: string, body: { photoId?: string; frame?: ItemFrame; touches?: TouchUp[]; reset?: boolean }) => call<Item>(`/api/items/${itemId}/icon`, { method: 'POST', body }),
  askHelp: (homeId: string, body: { kind: ServiceKind; when: 'soon' | 'next-visit'; by: 'her' | 'student'; note?: string; fixId?: string }) =>
    call<ServiceRequest[]>(`/api/home/${homeId}/services`, { method: 'POST', body }),
  bookHelp: (homeId: string, sid: string, body: { workerId: string; date: string; hours?: number }) =>
    call<ServiceRequest[]>(`/api/home/${homeId}/services/${sid}/book`, { method: 'POST', body }),
  helpStatus: (homeId: string, sid: string, body: { status?: 'done' | 'cancelled'; feedback?: ServiceFeedback }) =>
    call<ServiceRequest[]>(`/api/home/${homeId}/services/${sid}/status`, { method: 'POST', body }),
  addFieldNote: (homeId: string, kind: FieldNoteKind, text: string, by: string) =>
    call<FieldNote[]>(`/api/home/${homeId}/fieldnotes`, { method: 'POST', body: { kind, text, by } }),
  checkReport: (text: string) => call<CheckResult>('/api/report/check', { method: 'POST', body: { text } }),
  sendReport: (homeId: string, text: string, by: string, readConfirmed: boolean) => call<Visit>(`/api/home/${homeId}/report`, { method: 'POST', body: { text, by, readConfirmed } }),
  studentStep: (homeId: string, studentId: string, step: ReadinessStep, passed: boolean) =>
    call<Student>(`/api/home/${homeId}/students/${studentId}/step`, { method: 'POST', body: { step, passed } }),
  roomPhoto: (homeId: string, roomId: string, base64: string, mime: string) =>
    call<Room>(`/api/home/${homeId}/rooms/${roomId}/photos`, { method: 'POST', body: { base64, mime } }),
  activity: (homeId: string, activityId: string, status: ActivityStatus) =>
    call<CommunityActivity>(`/api/home/${homeId}/activities/${activityId}`, { method: 'POST', body: { status } }),
  prepareLetter: (homeId: string, note?: string) => call<Letter>(`/api/home/${homeId}/letters`, { method: 'POST', body: note !== undefined ? { note } : {} }),
  letterStatus: (letterId: string, status: Letter['status'], opts?: { by: string; readConfirmed: boolean }) => call<Letter>(`/api/letters/${letterId}/status`, { method: 'POST', body: { status, ...opts } }),
  logCall: (homeId: string, body: { by?: string; minutes?: number; mood?: CallMood; note?: string; followUp?: boolean }) =>
    call<Call[]>(`/api/home/${homeId}/calls`, { method: 'POST', body }),
  checkout: (homeId: string, planId: string) => call<CheckoutResult>('/api/checkout', { method: 'POST', body: { homeId, planId } }),
};

// Reads a local file or blob URI (photo, recording) as base64.
export async function uriToBase64(uri: string): Promise<{ base64: string; mime: string }> {
  const blob = await (await fetch(uri)).blob();
  const dataUrl: string = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Could not read the file.'));
    r.readAsDataURL(blob);
  });
  const [head, base64] = dataUrl.split(',');
  const mime = head.match(/data:([^;]+)/)?.[1] ?? blob.type ?? 'application/octet-stream';
  return { base64, mime };
}
