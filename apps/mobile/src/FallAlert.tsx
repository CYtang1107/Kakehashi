import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { CIRCLE_ROLES, pick, type CircleRole, type FallResult, type FallView, type FallViewer, type Home } from '@kakehashi/shared';
import { AccessibleSwitch, AppText, Button, Card, StatusBanner } from './ui';
import { api } from './api';
import { useAuth } from './auth';
import { HOME_ID, useData } from './data';
import { ScreenNotice } from './design-system/ScreenNotice';
import { useAccessibilityPreferences } from './design-system/preferences';
import { useResponsiveLayout } from './design-system/useResponsiveLayout';
import { useI18n, type Lang } from './i18n';
import { control, radii, spacing } from './theme';

const POLL_MS = 10_000;
const time = (iso: string, lang: Lang) => new Date(iso).toLocaleTimeString(lang === 'ja' ? 'ja-JP' : 'en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tokyo' });

type Ctx = { view: FallView | null; offline: boolean; busy: boolean; failed: boolean; act: (run: () => Promise<FallView>) => Promise<boolean>; refresh: () => Promise<void> };
const FallCtx = createContext<Ctx>({ view: null, offline: false, busy: false, failed: false, act: async () => false, refresh: async () => {} });

// Asks the server every 10 seconds while the app is open. There are no push notifications, so a closed app shows nothing.
export function FallAlertProvider({ children }: { children: React.ReactNode }) {
  const role = useAuth().user?.role;
  const viewer: FallViewer | null = role === 'her' || role === 'family' || role === 'student' ? role : null;
  const [view, setView] = useState<FallView | null>(null);
  const [misses, setMisses] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const keep = useCallback((next: FallView) => setView((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next)), []);
  const refresh = useCallback(async () => {
    if (!viewer) return;
    try { keep(await api.fallAlert(HOME_ID, viewer)); setMisses(0); } catch { setMisses((n) => Math.min(n + 1, 3)); }
  }, [viewer, keep]);
  useEffect(() => {
    setView(null); setMisses(0); setFailed(false);
    if (!viewer) return;
    refresh();
    const timer = setInterval(refresh, POLL_MS);
    return () => clearInterval(timer);
  }, [viewer, refresh]);
  const act = useCallback(async (run: () => Promise<FallView>) => {
    setBusy(true); setFailed(false);
    try { keep(await run()); return true; } catch { setFailed(true); refresh(); return false; } finally { setBusy(false); }
  }, [keep, refresh]);
  // Three misses in a row (about 30 seconds) means alerts may not be getting through.
  const value = useMemo(() => ({ view, offline: misses >= 3, busy, failed, act, refresh }), [view, misses, busy, failed, act, refresh]);
  const banner = view?.alert && (viewer === 'family' || viewer === 'student') ? <FallBanner viewer={viewer} /> : null;
  return <FallCtx.Provider value={value}><ScreenNotice.Provider value={banner}>{children}</ScreenNotice.Provider></FallCtx.Provider>;
}

function useNames() {
  const { data } = useData();
  const { t, lang } = useI18n();
  const home: Home | undefined = data?.home;
  const pair = home?.students.filter((s) => s.role === 'pair').map((s) => s.name) ?? [];
  const son = home ? pick(lang, home.childName, home.childNameJa) : '';
  const her = !home ? '' : lang === 'ja' && home.seniorNameJa ? `${home.seniorNameJa.split(' ')[1]}さん` : home.seniorName.split(' ')[0];
  // "Kenji, Yui and Arif"
  const list = (names: string[]) => (lang === 'ja' ? names.join('・') : names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
  return {
    her,
    // One person: the student app signs in as the first of the pair, as the weather check-in does.
    one: (r: CircleRole) => (r === 'family' ? son : r === 'students' ? pair[0] ?? '' : t('faNeighbour')),
    all: (r: CircleRole) => (r === 'family' ? son : r === 'students' ? list(pair) : t('faNeighbour')),
    // Only the people the app can really reach.
    inApp: (told: CircleRole[]) => list([...(told.includes('family') ? [son] : []), ...(told.includes('students') ? pair : [])]),
  };
}

// Family and students, at the top of every page while an alert is open.
function FallBanner({ viewer }: { viewer: 'family' | 'student' }) {
  const { view, busy, failed, act } = useContext(FallCtx);
  const { palette, preferences } = useAccessibilityPreferences();
  const { cardPadding, contentGap } = useResponsiveLayout();
  const { t, lang } = useI18n();
  const { her, one } = useNames();
  const a = view?.alert;
  if (!a) return null;

  const me: CircleRole = viewer === 'family' ? 'family' : 'students';
  const mine = a.checking?.by === me;
  const by = a.checking ? one(a.checking.by) : '';
  const result = a.result;
  const asked = a.kind === 'sos' ? t('faSosBody', { her }) : t('faFallBody', { her });
  const [title, body] = ((): [string, string] => {
    switch (a.stage) {
      case 'closed': return result?.result === 'with-her'
        ? [t('faWithHerTitle', { her }), t('faResultBody', { by: one(result.by), time: time(result.at, lang) })]
        : [t('faFineTitle', { her }), result ? t('faResultBody', { by: one(result.by), time: time(result.at, lang) }) : ''];
      case 'decide': return result?.result === 'no-answer'
        ? [t('faNoAnswerTitle', { her }), `${t('faNoAnswerBody', { by: one(result.by), time: time(result.at, lang) })} ${t('fa119')}`]
        : [t('faNeedsHelpTitle', { her }), `${t('faResultBody', { by: result ? one(result.by) : '', time: result ? time(result.at, lang) : '' })} ${t('fa119')}`];
      case 'checking': return mine ? [t('faMineTitle', { her }), t('faMineBody')] : [t('faOtherTitle', { by, her }), t('faOtherBody')];
      case 'overdue': return mine ? [t('faMineLateTitle', { her }), t('faMineBody')] : [t('faLateTitle', { by }), t('faLateBody', { by, her })];
      case 'unanswered': return [t('faUnansweredTitle', { her }), t('faUnansweredBody')];
      default: return [a.kind === 'sos' ? t('faSosTitle', { her, time: time(a.askedAt, lang) }) : t('faFallTitle', { time: time(a.askedAt, lang) }), asked];
    }
  })();

  const urgent = a.stage === 'unanswered' || a.stage === 'decide' || a.stage === 'overdue' || a.kind === 'sos' && a.stage === 'asked';
  const calm = a.stage === 'closed' || a.stage === 'checking';
  const fg = calm ? palette.primary : urgent ? palette.danger : palette.warningText;
  const bg = calm ? palette.secondary : urgent ? palette.dangerSurface : palette.warningSurface;
  const canTake = a.stage === 'asked' || a.stage === 'unanswered' || (a.stage === 'overdue' && !mine);
  const canReport = (mine && (a.stage === 'checking' || a.stage === 'overdue')) || a.stage === 'decide';
  const results: [FallResult, 'faFine' | 'faNeedsHelp' | 'faNoAnswer' | 'faWithHer', React.ComponentProps<typeof Button>['icon']][] = a.stage === 'decide'
    ? [['with-her', 'faWithHer', 'user-check'], ['fine', 'faFine', 'check'], ...(result?.result === 'no-answer' ? [['needs-help', 'faNeedsHelp', 'alert-circle'] as const] : [])] as never
    : [['fine', 'faFine', 'check'], ['needs-help', 'faNeedsHelp', 'alert-circle'], ['no-answer', 'faNoAnswer', 'phone-missed']];
  const send = (r: FallResult) => act(() => api.fallResult(HOME_ID, viewer, r));

  return <View testID="fall-alert" accessibilityRole={calm ? undefined : 'alert'} accessibilityLiveRegion={calm ? 'polite' : 'assertive'}
    style={{ minWidth: 0, gap: Math.min(spacing.lg, contentGap), padding: cardPadding, borderRadius: radii.card, backgroundColor: bg,
      borderWidth: preferences.highContrast || urgent ? 2 : 0, borderColor: fg }}>
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md }}>
      <Feather name={a.stage === 'closed' ? 'check-circle' : 'bell'} size={control.icon} color={fg} accessible={false} />
      <View style={{ flex: 1, minWidth: 0, gap: spacing.sm }}>
        <AppText variant="section" style={{ color: fg }}>{title}</AppText>
        <AppText>{body}</AppText>
        {a.okAt && a.stage !== 'closed' ? <AppText variant="bodyBold">{t('faOkNote', { her, time: time(a.okAt, lang) })}</AppText> : null}
        {!calm && a.told.includes('neighbour') ? <AppText variant="caption">{t('faNeighbourNote', { name: t('faNeighbour') })}</AppText> : null}
        {a.simulated ? <AppText variant="caption">{t('faSimulated')}</AppText> : null}
      </View>
    </View>
    {failed ? <AppText accessibilityLiveRegion="polite" style={{ color: palette.danger }}>{t('faActionFailed')}</AppText> : null}
    {canTake ? <Button label={t('faChecking')} icon="phone" busy={busy} onPress={() => act(() => api.fallCheck(HOME_ID, viewer))} /> : null}
    {canReport ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
      {results.map(([r, label, icon], i) => <Button key={r} label={t(label)} icon={icon} kind={i === 0 ? 'primary' : 'secondary'} disabled={busy} onPress={() => send(r)} />)}
    </View> : null}
  </View>;
}

// Family home: would a possible fall reach them now? Says so plainly when it would not.
export function FamilyFallLine() {
  const { view, offline } = useContext(FallCtx);
  const { t } = useI18n();
  const { her } = useNames();
  if (offline) return <AppText variant="caption">{t('faOffline')}</AppText>;
  if (!view) return null;
  return <AppText variant="caption">{t(!view.connected ? 'faNoPendant' : view.tellsYou ? 'faTellsYou' : 'faNotTold', { her })}</AppText>;
}

// Students look after the pendant itself.
export function usePendantLine(): string | undefined {
  const { view } = useContext(FallCtx);
  const { t } = useI18n();
  const p = view?.pendant;
  if (!p) return undefined;
  return t(!view.connected ? 'faNotSetUp' : p.offline ? 'faQuiet' : p.low ? 'faLow' : 'faWorking');
}
export function PendantCard() {
  const { view, offline } = useContext(FallCtx);
  const { t, lang } = useI18n();
  const { her } = useNames();
  const p = view?.pendant;
  if (offline) return <StatusBanner tone="warning" title={t('faOffline')} />;
  if (!p) return null;
  if (!view.connected) return <StatusBanner title={t('faNotSetUp')} message={t('faNotSetUpBody')} />;
  return <Card>
    <AppText variant="section">{t(p.offline ? 'faQuiet' : p.low ? 'faLow' : 'faWorking')}</AppText>
    {p.offline ? <AppText>{t('faQuietBody', { her })}</AppText> : p.low ? <AppText>{t('faLowBody', { her })}</AppText> : null}
    <AppText variant="caption">{p.lastSeenAt ? t('faLastSeen', { time: new Date(p.lastSeenAt).toLocaleString(lang === 'ja' ? 'ja-JP' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tokyo' }) }) : ''}{p.battery === undefined ? '' : ` · ${t('faBattery', { n: p.battery })}`}</AppText>
    <AppText variant="caption">{t(view.tellsYou ? 'faTellsYou' : 'faNotTold', { her })}</AppText>
    {p.simulated ? <AppText variant="caption">{t('faSimulated')}</AppText> : null}
  </Card>;
}

// Her Today page, only while her circle is being asked: who is coming to check, and a way to say she is OK.
export function HerFallLine() {
  const { view, busy, failed, act } = useContext(FallCtx);
  const { t, lang } = useI18n();
  const { one, inApp } = useNames();
  const a = view?.alert;
  if (!a) return null;
  const checking = a.checking && a.stage === 'checking';
  return <View style={{ gap: spacing.md }}>
    <StatusBanner title={checking ? t('faHerChecking', { by: one(a.checking!.by) }) : t(a.kind === 'sos' ? 'faHerSos' : 'faHerAsked', { names: inApp(a.told) })}
      message={a.okAt ? t('faHerOkDone', { time: time(a.okAt, lang) }) : t('faHer119')}
      action={a.okAt ? undefined : { label: t('faHerOk'), icon: 'check', busy, onPress: () => { act(() => api.fallOk(HOME_ID)); } }} />
    {failed ? <AppText accessibilityLiveRegion="polite">{t('faActionFailed')}</AppText> : null}
    {a.simulated ? <AppText variant="caption">{t('faSimulated')}</AppText> : null}
  </View>;
}

// One line under the link on My Home.
export function HerFallSummary() {
  const { view } = useContext(FallCtx);
  const { t } = useI18n();
  const { inApp } = useNames();
  if (!view?.people) return null;
  const told = CIRCLE_ROLES.filter((r) => view.people![r]);
  return <AppText variant="caption">{!view.connected ? t('faHerNoPendant') : view.on ? t('faHerOn', { names: inApp(told) }) : t('faHerOff')}</AppText>;
}

// Her page: on or off, and who is asked. Only she changes it.
export function HerFallSettings() {
  const { view, offline, busy, act, refresh } = useContext(FallCtx);
  const { t } = useI18n();
  const { all } = useNames();
  const [note, setNote] = useState<'faKeepOne' | 'faActionFailed' | null>(null);
  if (!view?.people) return offline ? <StatusBanner tone="error" title={t('faOffline')} action={{ label: t('retry'), onPress: refresh }} /> : null;
  const { people, on } = view;
  const save = async (body: Parameters<typeof api.fallSettings>[1]) => { setNote(null); if (!await act(() => api.fallSettings(HOME_ID, body))) setNote('faActionFailed'); };
  const toggle = (r: CircleRole, value: boolean) => {
    const next = { ...people, [r]: value };
    if (!next.family && !next.students) { setNote('faKeepOne'); return; }
    save({ people: { [r]: value } });
  };
  return <>
    <HerFallLine />
    {!view.connected ? <StatusBanner tone="warning" title={t('faHerNoPendant')} message={t('faHerNoPendantBody')} /> : null}
    <AccessibleSwitch label={t('faSwitch')} description={t(on ? 'faSwitchOn' : 'faSwitchOff')} value={Boolean(on)} disabled={busy} onValueChange={(v) => save({ on: v })} />
    <View style={{ gap: spacing.md }}>
      <AppText variant="section">{t('faWho')}</AppText>
      {CIRCLE_ROLES.map((r) => <AccessibleSwitch key={r} label={all(r)} description={t(`faRole_${r}` as const)} value={people[r]} disabled={busy} onValueChange={(v) => toggle(r, v)} />)}
      {note ? <StatusBanner tone="warning" title={t(note)} /> : null}
    </View>
    <Card>
      <AppText variant="section">{t('faHow')}</AppText>
      <AppText>{t('faHow1')}</AppText>
      <AppText>{t('faHow2')}</AppText>
      <AppText variant="bodyBold">{t('faHowSos')}</AppText>
    </Card>
    <StatusBanner title={t('faLimitsTitle')} message={t('faLimits')} />
  </>;
}

export const useFall = () => useContext(FallCtx);
export const useHerName = () => useNames().her;
