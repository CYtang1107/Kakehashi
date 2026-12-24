import React, { useState } from 'react';
import { View } from 'react-native';
import { fallFixes, fixCost, pick, type FallAnswer, type FixKind } from '@kakehashi/shared';
import { AppText, Button, Card, Field, Pill, StatusBanner } from './ui';
import { api } from './api';
import { useData } from './data';
import { useAccessibilityPreferences } from './design-system/preferences';
import { useFall, useHerName } from './FallAlert';
import { useI18n } from './i18n';
import { getFixColors } from './SaferHome';
import { spacing, yen } from './theme';

function useWhen() {
  const { lang } = useI18n();
  return (iso: string) => new Date(iso).toLocaleString(lang === 'ja' ? 'ja-JP' : 'en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tokyo' });
}

// Before going in: so the pair knows there is a question for her today.
export function FallFollowUpNote({ onOpen }: { onOpen: () => void }) {
  const { view } = useFall();
  const { t } = useI18n();
  const when = useWhen();
  const r = view?.review;
  if (!r) return null;
  return <StatusBanner title={t(r.kind === 'sos' ? 'ffNoteSos' : 'ffNoteFall', { when: when(r.at) })} message={t('ffNoteBody')} action={{ label: t('ffNoteOpen'), icon: 'chevron-right', onPress: onOpen }} />;
}

// With her: where it happened, if she wants to say, and what might help there. She decides each fix, as always.
export function FallFollowUpCard() {
  const { view, busy, failed, act } = useFall();
  const { data, refresh, showToast } = useData();
  const { palette } = useAccessibilityPreferences();
  const { t, lang } = useI18n();
  const when = useWhen();
  const her = useHerName();
  const [place, setPlace] = useState<string | null>(null);
  const [kind, setKind] = useState<FixKind | null>(null);
  const [amount, setAmount] = useState('1');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState(false);
  const r = view?.review;
  if (!r || !data) return null;
  const { home } = data;
  const room = home.rooms.find((x) => x.id === place);
  const { waiting, ideas } = room ? fallFixes(home.safety, room.id, r.afterDark) : { waiting: [], ideas: [] };
  const tone = getFixColors(palette);
  const choose = (id: string) => { setPlace(id); setKind(null); setAmount('1'); setError(false); };
  const answer = async (a: FallAnswer) => { if (await act(() => api.fallReview(home.id, r.alertId, a))) { setPlace(null); setKind(null); showToast(t('saved')); } };
  // The plan's note stays empty: the family may not know about the alert, so the plan does not mention it.
  const add = async () => {
    if (!room || !kind) return;
    setAdding(true); setError(false);
    try { await api.addFix(home.id, { roomId: room.id, kind, amount: Number(amount) }); await refresh(); setKind(null); setAmount('1'); showToast(t('saved')); }
    catch { setError(true); } finally { setAdding(false); }
  };
  const row = { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm } as const;

  return <Card tint>
    <AppText variant="section">{t(r.kind === 'sos' ? 'ffNoteSos' : 'ffNoteFall', { when: when(r.at) })}</AppText>
    <AppText>{t('ffAsk', { her })}</AppText>
    <View style={row}>
      {home.rooms.map((x) => <Button key={x.id} label={pick(lang, x.name, x.nameJa)} kind="secondary" selected={place === x.id} onPress={() => choose(x.id)} />)}
      <Button label={t('ffElsewhere')} kind="secondary" selected={place === 'elsewhere'} onPress={() => choose('elsewhere')} />
    </View>
    {place === 'elsewhere' ? <AppText>{t('ffElsewhereBody')}</AppText> : null}
    {waiting.length ? <View style={{ gap: spacing.sm }}>
      <AppText variant="bodyBold">{t('ffWaiting')}</AppText>
      {waiting.map((f) => <View key={f.id} style={[row, { alignItems: 'center' }]}>
        <AppText style={{ flexShrink: 1 }}>{t(`fix_${f.kind}`)}</AppText>
        <Pill label={t(`fixstatus_${f.status}` as 'fixstatus_agreed')} color={tone[f.status].fg} bg={tone[f.status].bg} />
      </View>)}
      <AppText variant="caption">{t('ffWaitingBody')}</AppText>
    </View> : null}
    {ideas.length ? <View style={{ gap: spacing.sm }}>
      <AppText variant="bodyBold">{t(r.afterDark && ideas[0] === 'light' ? 'ffIdeasDark' : 'ffIdeas')}</AppText>
      <View style={row}>{ideas.map((k) => <Button key={k} label={t(`fix_${k}`)} kind="secondary" selected={kind === k} onPress={() => { setKind(k); setAmount('1'); }} />)}</View>
    </View> : null}
    {room && kind ? <View style={{ gap: spacing.sm }}>
      <Field label={t('amountLabel')} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
      <Button label={t('ffAdd', { fix: t(`fix_${kind}`), price: yen(fixCost({ kind, amount: Number(amount) || 0 })) })} icon="plus" busy={adding} disabled={!(Number(amount) > 0)} onPress={add} />
      <AppText variant="caption">{t('ffAddBody')}</AppText>
    </View> : null}
    {error || failed ? <StatusBanner tone="error" title={t('rSaveError')} /> : null}
    <View style={row}>
      <Button label={t('ffTalked')} icon="check" kind={place ? 'primary' : 'secondary'} busy={busy} disabled={!place} onPress={() => answer('talked')} />
      <Button label={t('ffNotAFall')} kind="secondary" disabled={busy} onPress={() => answer('not-a-fall')} />
      <Button label={t('ffRatherNot')} kind="secondary" disabled={busy} onPress={() => answer('rather-not')} />
    </View>
    <AppText variant="caption">{t('ffPrivacy')}</AppText>
    {r.simulated ? <AppText variant="caption">{t('faSimulated')}</AppText> : null}
  </Card>;
}
