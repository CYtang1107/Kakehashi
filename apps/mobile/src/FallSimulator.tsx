import React, { useState } from 'react';
import { View } from 'react-native';
import type { FallStage } from '@kakehashi/shared';
import { AppText, Button, StatusBanner } from './ui';
import { api } from './api';
import { HOME_ID } from './data';
import { useFallRefresh } from './FallAlert';
import { useI18n } from './i18n';

// Demo tooling on /developer/agents: acts as the pendant for the example family. Every alert it makes says "Simulated".
export function FallSimulator() {
  const ja = useI18n().lang === 'ja';
  const c = (en: string, jp: string) => (ja ? jp : en);
  const refresh = useFallRefresh();
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<{ action: string; told: boolean; stage: FallStage | null } | null>(null);
  const [error, setError] = useState('');
  const run = async (action: string) => {
    setBusy(true); setError('');
    try { setLast({ action, ...await api.fallSimulate(HOME_ID, action) }); await refresh(); }
    catch (e) { setLast(null); setError(e instanceof Error ? e.message : c('That did not work.', '実行できませんでした。')); }
    finally { setBusy(false); }
  };
  const outcome = !last ? '' : last.action === 'clear' ? c('Simulated alerts cleared.', '模擬のお知らせを消しました。')
    : last.action === 'later' ? c(`Three minutes later. Stage: ${last.stage}.`, `3分後です。段階：${last.stage}`)
    : last.action === 'status' ? c('Only students see this, on their Pendant page. It is not an alarm.', '学生のペンダント画面だけに表示されます。警報ではありません。')
    : last.action === 'cancelled' ? c('Logged for tuning. Nobody was asked.', '調整用に記録しました。誰にも知らせていません。')
    : last.told ? c('Her circle was asked. Open the family or student app to answer.', '見守りの輪に知らせました。家族か学生の画面で応答できます。')
    : c('Nobody was asked: she has switched the alert off, or a real alert is open.', '誰にも知らせていません：ご本人が止めているか、実際のお知らせが出ています。');
  return <View style={{ gap: 16 }}>
    <AppText>{c('Acts as her pendant for the example family. No real pendant, message or call is involved.', '架空のご家族のペンダントとして動作します。実際のペンダント・連絡・電話は使いません。')}</AppText>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
      <Button label={c('Possible fall, no answer', '転倒の可能性・応答なし')} icon="bell" disabled={busy} onPress={() => run('possible_fall')} />
      <Button label={c('She holds SOS', 'SOSを長押し')} icon="alert-circle" kind="secondary" disabled={busy} onPress={() => run('sos')} />
      <Button label={c('She presses “I’m OK”', '「大丈夫」を押す')} icon="check" kind="secondary" disabled={busy} onPress={() => run('cancelled')} />
      <Button label={c('Low battery', '電池が少ない')} icon="battery" kind="secondary" disabled={busy} onPress={() => run('status')} />
      <Button label={c('Three minutes pass', '3分経過')} icon="clock" kind="secondary" disabled={busy} onPress={() => run('later')} />
      <Button label={c('Clear', '消す')} icon="x" kind="tertiary" disabled={busy} onPress={() => run('clear')} />
    </View>
    {error ? <StatusBanner tone="warning" title={error} /> : outcome ? <StatusBanner title={outcome} /> : null}
  </View>;
}
