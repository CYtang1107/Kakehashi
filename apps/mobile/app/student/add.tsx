import React, { useState } from 'react';
import { Platform, View } from 'react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { pick as say, type Estimate, type Item } from '@kakehashi/shared';
import { AppText as Text } from '../../src/design-system/AppText';
import { useAccessibilityPreferences } from '../../src/design-system/preferences';
import { useResponsiveLayout } from '../../src/design-system/useResponsiveLayout';
import { StatusBanner, Button, Card, Field, Fold, ReadConfirm, Screen } from '../../src/ui';
import { StoryRecorder } from '../../src/Audio';
import { Home3D } from '../../src/Home3D';
import { pictureFor } from '../../src/pictures';
import { PlaceItem, firstSpot, type Spot } from '../../src/PlaceItem';
import { ScanItem, type Scan } from '../../src/ScanItem';
import { useData } from '../../src/data';
import { useI18n } from '../../src/i18n';
import { useKept } from '../../src/kept';
import { api } from '../../src/api';
import { type, yen } from '../../src/theme';

type Photo = { uri: string; base64: string; mime: string };
type Step = 'photo' | 'scan' | 'place' | 'done';

// Phone photos are far larger than needed. In a browser, make a smaller copy first so each step stays quick.
async function smaller(uri: string): Promise<Photo | null> {
  if (Platform.OS !== 'web') return null;
  const img = await createImageBitmap(await (await fetch(uri)).blob(), { imageOrientation: 'from-image' });
  const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  const data = c.toDataURL('image/jpeg', 0.86);
  return { uri: data, base64: data.split(',')[1], mime: 'image/jpeg' };
}

// Adding an item on a visit: her OK and a photo, the scan, its place in the house, then its story.
export default function AddItem() {
  const { data, replaceItem } = useData();
  const { t, lang } = useI18n();
  const { compact } = useResponsiveLayout();
  const { where } = useKept();
  const [step, setStep] = useState<Step>('photo');
  const [okay, setOkay] = useState(false);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [scan, setScan] = useState<Scan | null>(null);
  const [name, setName] = useState('');
  const [spot, setSpot] = useState<Spot | null>(null);
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [added, setAdded] = useState<Item | null>(null);
  const [words, setWords] = useState('');
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState<'photo' | 'estimate' | 'save' | 'story' | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!data) return <Screen>{null}</Screen>;

  const run = async (what: NonNullable<typeof busy>, fn: () => Promise<void>) => {
    setBusy(what); setError(null);
    try { await fn(); } catch { setError(t('rSaveError')); } finally { setBusy(null); }
  };
  const pickPhoto = (camera: boolean) => run('photo', async () => {
    if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) { setError(t('rCameraDenied')); return; }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.5, base64: true, allowsEditing: false };
    const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    const a = r.assets?.[0];
    if (r.canceled || !a?.base64) return;
    setPhoto(await smaller(a.uri).catch(() => null) ?? { uri: a.uri, base64: a.base64, mime: a.mimeType ?? 'image/jpeg' });
    setEstimate(null); setScan(null); setStep('scan');
  });
  const toPlace = () => {
    setSpot((s) => s ?? firstSpot(data.home, data.items, data.home.rooms.find((r) => r.status === 'now')?.id ?? data.home.rooms[0].id));
    setStep('place');
  };
  const getEstimate = () => run('estimate', async () => { setEstimate(await api.estimate({ base64: photo?.base64, mime: photo?.mime, name: name.trim() || undefined })); });
  const save = () => run('save', async () => {
    const item = await api.addItem({ homeId: data.home.id, name: name.trim(), ...spot!, estimate: estimate ?? undefined,
      ...(photo && scan ? { photo: { base64: photo.base64, mime: photo.mime }, photoOk: okay, frame: scan.frame, touches: scan.touches } : {}) });
    replaceItem(item); setAdded(item); setStep('done');
  });
  const keepStory = () => run('story', async () => { const it = await api.update(added!.id, { story: words.trim() }); replaceItem(it); setAdded(it); setWriting(false); });
  const again = () => { setStep('photo'); setOkay(false); setPhoto(null); setScan(null); setName(''); setSpot(null); setEstimate(null); setAdded(null); setWords(''); setWriting(false); setError(null); };

  const picture = scan ? { uri: scan.picture.image, w: scan.picture.w, h: scan.picture.h } : pictureFor({ id: '', name });
  const cell = { flexBasis: 180, flexGrow: 1, flexShrink: 1, minWidth: 0 } as const;
  const oops = error ? <StatusBanner tone="error" title={error} /> : null;

  if (step === 'done' && added) {
    const item = data.items.find((i) => i.id === added.id) ?? added, room = data.home.rooms.find((r) => r.id === item.roomId);
    const label = say(lang, item.name, item.nameJa), told = Boolean(item.story || item.audioUrl);
    return (
      <Screen key="done" header={{ title: t('adHome', { name: label }), sub: room ? t('adHomeLead', { room: say(lang, room.name, room.nameJa), place: where(data.home, item) }) : undefined }}>
        <Home3D rooms={data.home.rooms} furniture={data.home.furniture} items={data.items} dropId={item.id} ratio={compact ? 1 : 1.7} />
        {told ? <StatusBanner tone="success" title={t('adStoryKept')} message={item.story} /> : (
          <Card>
            <Text style={type.section}>{t('adStoryAsk')}</Text>
            <Text style={type.body}>{t('adStoryLead')}</Text>
            <StoryRecorder item={item} consent={data.home.consent.recording} onSaved={(it) => { replaceItem(it); setAdded(it); }} />
            {writing ? <>
              <Field label={t('storyInHerWords')} multiline value={words} onChangeText={setWords} />
              <Button label={t('saveStory')} icon="check" busy={busy === 'story'} disabled={busy !== null || !words.trim()} onPress={keepStory} />
            </> : <Button label={t('adWrite')} icon="edit-2" kind="secondary" onPress={() => setWriting(true)} />}
            <Button label={t('adLater')} kind="tertiary" onPress={() => router.push('/student')} />
          </Card>
        )}
        {oops}
        <Button label={t('adAnother')} icon="plus" kind={told ? 'primary' : 'secondary'} onPress={again} />
        <Button label={t('adOpen')} icon="chevron-right" kind="tertiary" onPress={() => router.push(`/item/${item.id}?as=student`)} />
      </Screen>
    );
  }

  return (
    <Screen key={step} header={{ title: t('addTitle'), sub: t('rMemoryFirst') }}>
      <Steps now={step === 'photo' ? 0 : step === 'scan' ? 1 : 2} labels={[t('adStepPhoto'), t('adStepScan'), t('adStepPlace')]} />
      {step === 'photo' ? (
        <Card>
          <Text style={type.body}>{t('adPhotoLead')}</Text>
          <ReadConfirm checked={okay} onChange={setOkay} label={t('adPhotoOk')} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button label={t('takePhoto')} icon="camera" style={cell} disabled={!okay || busy !== null} onPress={() => pickPhoto(true)} />
            <Button label={t('choosePhoto')} icon="image" kind="secondary" style={cell} busy={busy === 'photo'} disabled={!okay || busy !== null} onPress={() => pickPhoto(false)} />
          </View>
          <Button label={t('adNoPhoto')} kind="tertiary" onPress={() => { setPhoto(null); setScan(null); toPlace(); }} />
        </Card>
      ) : null}
      {step === 'scan' && photo ? (
        <Card><ScanItem key={photo.uri.length + photo.uri.slice(-40)} uri={photo.uri} source={{ photo: { base64: photo.base64, mime: photo.mime } }} start={scan ?? undefined} onBack={() => setStep('photo')} onDone={(s) => { setScan(s); toPlace(); }} /></Card>
      ) : null}
      {step === 'place' && spot ? <>
        <Card>
          <Field label={t('itemName')} value={name} onChangeText={setName} placeholder={t('rItemExample')} />
          <PlaceItem home={data.home} items={data.items} picture={picture} value={spot} onChange={setSpot} />
        </Card>
        <Fold title={t('whatWorth')} icon="tag" summary={t('worthHint')}>
          <Card>
            <Text style={type.caption}>{data.services.ai === 'claude' ? t('estimateBy', { source: t('sourceClaude') }) : t('estimateBy', { source: t('sourceOffline') })}</Text>
            {estimate ? (
              <View style={{ gap: 4 }}>
                <Text style={type.section}>{estimate.priceHighJpy > 0 ? `${yen(estimate.priceLowJpy)} – ${yen(estimate.priceHighJpy)}` : '¥0'}</Text>
                <Text style={type.bodyBold}>{estimate.category}</Text>
                <Text style={type.caption}>{t('routeIfLetGo', { route: t(`decision_${estimate.routeIfLetGo}`) })}</Text>
                <Text style={type.caption}>{estimate.reason}</Text>
              </View>
            ) : null}
            <Button label={busy === 'estimate' ? t('estimating') : t('getEstimate')} kind="secondary" icon="zap" busy={busy === 'estimate'} disabled={busy !== null || (!photo && !name.trim())} onPress={getEstimate} />
          </Card>
        </Fold>
        <Button label={t('addItem')} icon="plus" busy={busy === 'save'} disabled={busy !== null || !name.trim()} onPress={save} />
        <Button label={t('back')} kind="tertiary" disabled={busy !== null} onPress={() => setStep(photo ? 'scan' : 'photo')} />
      </> : null}
      {oops}
    </Screen>
  );
}

function Steps({ now, labels }: { now: number; labels: string[] }) {
  const { palette } = useAccessibilityPreferences();
  const { t } = useI18n();
  return (
    <View accessible accessibilityLabel={`${t('adSteps', { n: now + 1 })}: ${labels[now]}`} style={{ flexDirection: 'row', gap: 8 }}>
      {labels.map((label, i) => (
        <View key={label} style={{ flex: 1, gap: 6 }}>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: i <= now ? palette.primary : palette.line }} />
          <Text style={[type.caption, { color: i === now ? palette.primary : palette.textSecondary }]}>{label}</Text>
        </View>
      ))}
    </View>
  );
}
