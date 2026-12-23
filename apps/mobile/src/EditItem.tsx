import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { hasLeft, pick, type Home, type Item } from '@kakehashi/shared';
import { api } from './api';
import { useData } from './data';
import { AppText as Text } from './design-system/AppText';
import { useI18n } from './i18n';
import { pictureFor } from './pictures';
import { PlaceItem, type Spot } from './PlaceItem';
import { type } from './theme';
import { Button, ConfirmationDialog, Field, StatusBanner } from './ui';

// Students: put right a name, a size or a place, or take out something added by mistake.
export function EditItem({ item, home, items }: { item: Item; home: Home; items: Item[] }) {
  const { replaceItem, removeItem, showToast } = useData();
  const { t, lang } = useI18n();
  const [name, setName] = useState(item.name), [nameJa, setNameJa] = useState(item.nameJa ?? '');
  const [spot, setSpot] = useState<Spot>({ roomId: item.roomId, x: item.x, y: item.y, size: item.size ?? 'medium', kept: item.kept });
  const [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(false);
  const gone = hasLeft(item), label = pick(lang, item.name, item.nameJa);
  const kept = Boolean(item.delivery) || item.journey.some((j) => j.stage !== 'home' && j.stage !== 'sorted');

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(false);
    try { await fn(); } catch { setError(true); } finally { setBusy(false); }
  };
  const save = () => run(async () => {
    replaceItem(await api.itemDetails(item.id, { name: name.trim(), ...(item.nameJa ? { nameJa: nameJa.trim() } : {}), size: spot.size, ...(gone ? {} : { roomId: spot.roomId, ...(spot.kept ? { kept: spot.kept } : { x: spot.x, y: spot.y }) }) }));
    showToast(t('saved'));
  });
  const remove = () => run(async () => {
    await api.removeItem(item.id);
    setAsking(false);
    showToast(t('edRemoved', { name: label }), { label: t('edUndo'), onPress: () => {
      api.restoreItem(item.id).then((back) => { replaceItem(back); showToast(t('edBack', { name: label })); }).catch(() => showToast(t('edFail')));
    } });
    router.replace('/student');
    removeItem(item.id);
  });

  return (
    <View style={{ gap: 16 }}>
      <Field label={t('itemName')} value={name} onChangeText={setName} />
      {item.nameJa ? <Field label={t('edNameJa')} value={nameJa} onChangeText={setNameJa} /> : null}
      {gone ? <Text style={type.body}>{t('edGone')}</Text>
        : <PlaceItem home={home} items={items.filter((i) => i.id !== item.id)} picture={pictureFor(item)} value={spot} onChange={setSpot} />}
      <Button label={t('edSave')} icon="check" busy={busy && !asking} disabled={busy || !name.trim()} onPress={save} />
      {kept ? <Text style={type.caption}>{t('edKept')}</Text> : <Button label={t('edRemove')} icon="trash-2" kind="danger" disabled={busy} onPress={() => setAsking(true)} />}
      {error && !asking ? <StatusBanner tone="error" title={t('edFail')} /> : null}
      <ConfirmationDialog visible={asking} title={t('edRemoveAsk', { name: label })} message={t('edRemoveBody')} confirmLabel={t('edRemove')} destructive busy={busy} onCancel={() => { setAsking(false); setError(false); }} onConfirm={remove}>
        {error ? <StatusBanner tone="error" title={t('edFail')} /> : null}
      </ConfirmationDialog>
    </View>
  );
}
